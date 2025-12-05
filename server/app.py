from flask import Flask, request, jsonify, session
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import datetime, date
import os
import re
from enum import Enum
import pandas as pd
from config import config
from transaction_categorizer import categorize_transaction
from risk import calculate_risk_score, generate_risk_prompt, get_llm_advice
from trim import run_pipeline
from risk2 import generate_assets

app = Flask(__name__)

# Load configuration
config_name = os.environ.get('FLASK_ENV', 'development')
app.config.from_object(config[config_name])

# Initialize extensions
db = SQLAlchemy(app)
CORS(app, supports_credentials=True, origins=app.config['CORS_ORIGINS'])

# Configure session settings for CORS
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['SESSION_COOKIE_SECURE'] = False  # Set to True in production with HTTPS

# Enums for transaction types and categories
class TransactionType(Enum):
    WITHDRAW = "Withdraw"
    DEPOSIT = "Deposit"

class TransactionCategory(Enum):
    MANDATORY_UTILITIES = "Mandatory/Utilities"
    NON_MANDATORY = "Non-Mandatory"
    LUXURY_DISCRETIONARY = "Luxury/Discretionary"
    TRAVEL = "Travel"
    INVESTMENT_SAVINGS = "Investment/Savings"
    ADJUSTMENT = "Adjustment"

# User model
class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(128), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # Relationships
    risk_profiles = db.relationship('RiskProfile', backref='user', lazy=True, cascade='all, delete-orphan')
    transactions = db.relationship('Transaction', backref='user', lazy=True, cascade='all, delete-orphan')
    summaries = db.relationship('Summary', backref='user', lazy=True, cascade='all, delete-orphan')
    portfolios = db.relationship('Portfolio', backref='user', lazy=True, cascade='all, delete-orphan')
    
    def to_dict(self, include_risk_profile_status=False):
        user_dict = {
            'id': self.id,
            'name': self.name,
            'email': self.email,
            'created_at': self.created_at.isoformat()
        }
        
        if include_risk_profile_status:
            # Check if user has a risk profile
            has_risk_profile = RiskProfile.query.filter_by(user_id=self.id).first() is not None
            user_dict['has_risk_profile'] = has_risk_profile
        
        return user_dict

# RiskProfile model
class RiskProfile(db.Model):
    risk_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    age = db.Column(db.Integer, nullable=False)
    monthly_income = db.Column(db.Integer, nullable=False)
    EMI_burden = db.Column(db.Integer, nullable=False)
    dependants = db.Column(db.Integer, nullable=False)
    employment_type = db.Column(db.Integer, nullable=False)  # 1=Government, 2=Private, 3=Self-employed, etc.
    risk_score = db.Column(db.Integer, nullable=False)
    risk_category = db.Column(db.Integer, nullable=False)  # 1=Conservative, 2=Moderate, 3=Aggressive
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    def to_dict(self):
        return {
            'risk_id': self.risk_id,
            'user_id': self.user_id,
            'age': self.age,
            'monthly_income': self.monthly_income,
            'EMI_burden': self.EMI_burden,
            'dependants': self.dependants,
            'employment_type': self.employment_type,
            'risk_score': self.risk_score,
            'risk_category': self.risk_category,
            'created_at': self.created_at.isoformat()
        }

# Transaction model
class Transaction(db.Model):
    transaction_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    desc = db.Column(db.String(255), nullable=False)
    amount = db.Column(db.Integer, nullable=False)
    type = db.Column(db.Enum(TransactionType), nullable=False)
    date = db.Column(db.Date, nullable=False)
    category = db.Column(db.Enum(TransactionCategory), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    def to_dict(self):
        return {
            'transaction_id': self.transaction_id,
            'user_id': self.user_id,
            'desc': self.desc,
            'amount': self.amount,
            'type': self.type.value,
            'date': self.date.isoformat(),
            'category': self.category.value,
            'created_at': self.created_at.isoformat()
        }

# Summary model
class Summary(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    month = db.Column(db.String(20), nullable=False)
    year = db.Column(db.String(4), nullable=False)
    spending = db.Column(db.Integer, nullable=False)
    savings = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # Ensure unique combination of user, month, and year
    __table_args__ = (db.UniqueConstraint('user_id', 'month', 'year', name='unique_user_month_year'),)
    
    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'month': self.month,
            'year': self.year,
            'spending': self.spending,
            'savings': self.savings,
            'created_at': self.created_at.isoformat()
        }

# Portfolio model
class Portfolio(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    category = db.Column(db.String(255), nullable=False)
    surplus = db.Column(db.Integer, nullable=False)
    luxury = db.Column(db.Integer, nullable=False)
    total = db.Column(db.Integer, nullable=False)
    non_mandatory = db.Column(db.Integer, nullable=False)  # non-mandatory
    high = db.Column(db.Integer, nullable=False)
    mid = db.Column(db.Integer, nullable=False)
    low = db.Column(db.Integer, nullable=False)
    l_trim = db.Column(db.Integer, nullable=False)  # l-trim
    n_trim = db.Column(db.Integer, nullable=False)  # n-trim
    chosen_assets = db.Column(db.JSON, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'category': self.category,
            'surplus': self.surplus,
            'luxury': self.luxury,
            'total': self.total,
            'non_mandatory': self.non_mandatory,
            'high': self.high,
            'mid': self.mid,
            'low': self.low,
            'l_trim': self.l_trim,
            'n_trim': self.n_trim,
            'chosen_assets': self.chosen_assets,
            'created_at': self.created_at.isoformat()
        }

# Create tables
with app.app_context():
    db.create_all()

# Helper function for email validation
def is_valid_email(email):
    pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    return re.match(pattern, email) is not None

# Authentication routes
@app.route('/api/auth/register', methods=['POST'])
def register():
    try:
        data = request.get_json()
        
        # Validate required fields
        if not data or not all(k in data for k in ('name', 'email', 'password')):
            return jsonify({'detail': 'Missing required fields'}), 400
        
        name = data['name'].strip()
        email = data['email'].strip().lower()
        password = data['password']
        
        # Validate input
        if not name or not email or not password:
            return jsonify({'detail': 'All fields are required'}), 400
        
        if len(name) < 2:
            return jsonify({'detail': 'Name must be at least 2 characters long'}), 400
        
        if not is_valid_email(email):
            return jsonify({'detail': 'Please enter a valid email address'}), 400
        
        if len(password) < 6:
            return jsonify({'detail': 'Password must be at least 6 characters long'}), 400
        
        # Check if user already exists
        if User.query.filter_by(email=email).first():
            return jsonify({'detail': 'User with this email already exists'}), 400
        
        # Create new user
        password_hash = generate_password_hash(password)
        new_user = User(
            name=name,
            email=email,
            password_hash=password_hash
        )
        
        db.session.add(new_user)
        db.session.commit()
        
        # Return user data (without password)
        return jsonify(new_user.to_dict(include_risk_profile_status=True)), 201
        
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Registration error: {str(e)}")
        return jsonify({'detail': 'Registration failed'}), 500

@app.route('/api/auth/login', methods=['POST'])
def login():
    try:
        data = request.get_json()
        app.logger.info(f"Login attempt for email: {data.get('email') if data else 'No data'}")
        
        if not data or not all(k in data for k in ('email', 'password')):
            app.logger.warning("Missing required fields in login request")
            return jsonify({'detail': 'Email and password are required'}), 400
        
        email = data['email'].strip().lower()
        password = data['password']
        
        # Validate email format
        if not is_valid_email(email):
            app.logger.warning(f"Invalid email format: {email}")
            return jsonify({'detail': 'Please enter a valid email address'}), 400
        
        # Find user
        user = User.query.filter_by(email=email).first()
        
        if not user or not check_password_hash(user.password_hash, password):
            app.logger.warning(f"Invalid credentials for email: {email}")
            return jsonify({'detail': 'Invalid email or password'}), 401
        
        # Set session
        session['user_id'] = user.id
        session['user_email'] = user.email
        app.logger.info(f"Session set for user {user.id} ({user.email})")
        
        # Return user data with risk profile status
        return jsonify(user.to_dict(include_risk_profile_status=True)), 200
        
    except Exception as e:
        app.logger.error(f"Login error: {str(e)}")
        return jsonify({'detail': 'Login failed'}), 500

@app.route('/api/auth/logout', methods=['POST'])
def logout():
    try:
        session.clear()
        return jsonify({'message': 'Logged out successfully'}), 200
    except Exception as e:
        return jsonify({'detail': 'Logout failed'}), 500

@app.route('/api/auth/me', methods=['GET'])
def get_current_user():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        user = User.query.get(user_id)
        if not user:
            return jsonify({'detail': 'User not found'}), 404
        
        return jsonify(user.to_dict(include_risk_profile_status=True)), 200
    except Exception as e:
        return jsonify({'detail': 'Failed to get user info'}), 500

# Risk Profile endpoints
@app.route('/api/risk-profile', methods=['POST'])
def create_risk_profile():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        data = request.get_json()
        required_fields = ['age', 'monthly_income', 'EMI_burden', 'dependants', 'employment_type', 'risk_score', 'risk_category']
        
        if not data or not all(k in data for k in required_fields):
            return jsonify({'detail': 'Missing required fields'}), 400
        
        # Check if user already has a risk profile
        existing_profile = RiskProfile.query.filter_by(user_id=user_id).first()
        if existing_profile:
            return jsonify({'detail': 'Risk profile already exists for this user'}), 400
        
        new_profile = RiskProfile(
            user_id=user_id,
            age=data['age'],
            monthly_income=data['monthly_income'],
            EMI_burden=data['EMI_burden'],
            dependants=data['dependants'],
            employment_type=data['employment_type'],
            risk_score=data['risk_score'],
            risk_category=data['risk_category']
        )
        
        db.session.add(new_profile)
        db.session.commit()
        
        return jsonify(new_profile.to_dict()), 201
        
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Risk profile creation error: {str(e)}")
        return jsonify({'detail': 'Failed to create risk profile'}), 500

@app.route('/api/risk-profile', methods=['GET'])
def get_risk_profile():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        profile = RiskProfile.query.filter_by(user_id=user_id).first()
        if not profile:
            return jsonify({'detail': 'Risk profile not found'}), 404
        
        return jsonify(profile.to_dict()), 200
        
    except Exception as e:
        app.logger.error(f"Get risk profile error: {str(e)}")
        return jsonify({'detail': 'Failed to get risk profile'}), 500

@app.route('/api/risk-appetite/submit', methods=['POST'])
def submit_risk_appetite():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        data = request.get_json()
        required_fields = ['age', 'income', 'dependents', 'employment', 'emergencyFund', 'horizon', 'volatility', 'growth']
        
        if not data or not all(k in data for k in required_fields):
            return jsonify({'detail': 'Missing required fields'}), 400
        
        # Convert form data to the format expected by risk.py and trim.py
        income = int(data['income'])
        
        # Fetch actual luxury and nonmandatory spending from user's transactions
        user_transactions = Transaction.query.filter_by(user_id=user_id).all()
        
        luxury_spending = 0
        nonmandatory_spending = 0
        
        for transaction in user_transactions:
            if transaction.type.value == "Withdraw":  # Only count withdrawals as spending
                if transaction.category.value == "Luxury/Discretionary":
                    luxury_spending += transaction.amount
                elif transaction.category.value == "Non-Mandatory":
                    nonmandatory_spending += transaction.amount
        
        # If no transaction data available, use minimal defaults for trim calculation
        if luxury_spending == 0 and nonmandatory_spending == 0:
            luxury_spending = 1000  # Small amount for calculation
            nonmandatory_spending = 1000  # Small amount for calculation
        
        profile = {
            'age': int(data['age']),
            'income': income,
            'dependents': int(data['dependents']),
            'emp_type': data['employment'],
            'emergency_fund': int(data['emergencyFund']),  # For risk.py
            'ef_months': int(data['emergencyFund']),       # For trim.py
            'horizon': data['horizon'],
            'volatility': data['volatility'],
            'growth': data['growth'],
            'emi_burden': 0,  # Default value, could be added to form later
            'luxury': luxury_spending,      # Actual spending from transactions
            'nonmandatory': nonmandatory_spending  # Actual spending from transactions
        }
        
        # Calculate risk score and get LLM advice
        risk_result = calculate_risk_score(profile)
        risk_prompt = generate_risk_prompt(profile, risk_result)
        llm_advice = get_llm_advice(risk_prompt)
        
        # Generate assets data using risk2.py
        from risk2 import generate_assets
        assets_prompt = generate_assets(profile, risk_result)
        assets_response = get_llm_advice(assets_prompt)
        
        # Extract assets_data from the LLM response
        assets_data = None
        try:
            match = re.search(r'"chosen_assets":\s*\{.*?\}', assets_response, re.DOTALL)
            if match:
                json_str = '{' + match.group(0) + '}'  # wrap with braces to make valid JSON
                assets_data = json.loads(json_str)
        except Exception as e:
            app.logger.warning(f"Failed to extract assets_data: {str(e)}")
            assets_data = None
        
        # Get trim data and advisory
        trim_advisory = run_pipeline(profile)
        
        # Calculate actual trim data using the trim functions
        from trim import get_factor_adjustment, compute_trim
        adjustments = get_factor_adjustment(
            age=profile["age"],
            income=profile["income"],
            emi_burden=profile["emi_burden"],
            dependents=profile["dependents"],
            emp_type=profile["emp_type"],
            ef_months=profile["ef_months"],  # Now using the correct parameter name
            horizon=profile["horizon"],
            volatility=profile["volatility"],
            growth=profile["growth"]
        )
        
        # Calculate actual trim percentages and values
        actual_trim_data = compute_trim(profile["luxury"], profile["nonmandatory"], profile["income"], adjustments)
        
        # Create or update risk profile in database
        existing_profile = RiskProfile.query.filter_by(user_id=user_id).first()
        
        if existing_profile:
            # Update existing profile
            existing_profile.age = profile['age']
            existing_profile.monthly_income = profile['income']
            existing_profile.EMI_burden = profile['emi_burden']
            existing_profile.dependants = profile['dependents']
            existing_profile.employment_type = 1 if profile['emp_type'] == 'Salaried' else 2 if profile['emp_type'] == 'Self-Employed' else 3
            existing_profile.risk_score = risk_result['score']
            existing_profile.risk_category = 1 if risk_result['category'] == 'Conservative' else 2 if risk_result['category'] == 'Moderate' else 3
            risk_profile = existing_profile
        else:
            # Create new profile
            risk_profile = RiskProfile(
                user_id=user_id,
                age=profile['age'],
                monthly_income=profile['income'],
                EMI_burden=profile['emi_burden'],
                dependants=profile['dependents'],
                employment_type=1 if profile['emp_type'] == 'Salaried' else 2 if profile['emp_type'] == 'Self-Employed' else 3,
                risk_score=risk_result['score'],
                risk_category=1 if risk_result['category'] == 'Conservative' else 2 if risk_result['category'] == 'Moderate' else 3
            )
            db.session.add(risk_profile)
        
        db.session.commit()
        
        # Create or update portfolio entry
        existing_portfolio = Portfolio.query.filter_by(user_id=user_id).first()
        
        if existing_portfolio:
            # Update existing portfolio
            existing_portfolio.category = risk_result['category']
            existing_portfolio.surplus = int(actual_trim_data['total_trim'])
            existing_portfolio.luxury = int(actual_trim_data['luxury_trim_value'])
            existing_portfolio.non_mandatory = int(actual_trim_data['nonmand_trim_value'])
            existing_portfolio.high = risk_result['mix']['high']
            existing_portfolio.mid = risk_result['mix']['medium']
            existing_portfolio.low = risk_result['mix']['low']
            existing_portfolio.l_trim = int(actual_trim_data['luxury_trim_value'])
            existing_portfolio.n_trim = int(actual_trim_data['nonmand_trim_value'])
            existing_portfolio.total = int(actual_trim_data['total_trim'])
            existing_portfolio.chosen_assets = assets_data
            portfolio = existing_portfolio
        else:
            # Create new portfolio
            portfolio = Portfolio(
                user_id=user_id,
                category=risk_result['category'],
                surplus=int(actual_trim_data['total_trim']),
                luxury=int(actual_trim_data['luxury_trim_value']),
                non_mandatory=int(actual_trim_data['nonmand_trim_value']),
                high=risk_result['mix']['high'],
                mid=risk_result['mix']['medium'],
                low=risk_result['mix']['low'],
                l_trim=int(actual_trim_data['luxury_trim_value']),
                n_trim=int(actual_trim_data['nonmand_trim_value']),
                total=int(actual_trim_data['total_trim']),
                chosen_assets=assets_data
            )
            db.session.add(portfolio)
        
        db.session.commit()
        
        # Prepare response data
        response_data = {
            'risk_result': risk_result,
            'llm_advice': llm_advice,
            'trim_data': actual_trim_data,
            'trim_advisory': trim_advisory,
            'assets_data': assets_data,
            'risk_profile_id': risk_profile.risk_id,
            'portfolio_id': portfolio.id
        }
        
        return jsonify(response_data), 200
        
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Risk appetite submission error: {str(e)}")
        return jsonify({'detail': f'Failed to process risk appetite: {str(e)}'}), 500

# Transaction endpoints
@app.route('/api/transactions', methods=['POST'])
def create_transaction():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        data = request.get_json()
        required_fields = ['desc', 'amount', 'type', 'date', 'category']
        
        if not data or not all(k in data for k in required_fields):
            return jsonify({'detail': 'Missing required fields'}), 400
        
        # Validate transaction type
        if data['type'] not in [t.value for t in TransactionType]:
            return jsonify({'detail': 'Invalid transaction type'}), 400
        
        # Validate category
        if data['category'] not in [c.value for c in TransactionCategory]:
            return jsonify({'detail': 'Invalid transaction category'}), 400
        
        new_transaction = Transaction(
            user_id=user_id,
            desc=data['desc'],
            amount=data['amount'],
            type=TransactionType(data['type']),
            date=datetime.strptime(data['date'], '%Y-%m-%d').date(),
            category=TransactionCategory(data['category'])
        )
        
        db.session.add(new_transaction)
        db.session.commit()
        
        return jsonify(new_transaction.to_dict()), 201
        
    except ValueError as e:
        return jsonify({'detail': 'Invalid date format. Use YYYY-MM-DD'}), 400
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Transaction creation error: {str(e)}")
        return jsonify({'detail': 'Failed to create transaction'}), 500

@app.route('/api/transactions', methods=['GET'])
def get_transactions():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        transactions = Transaction.query.filter_by(user_id=user_id).order_by(Transaction.date.desc()).all()
        return jsonify([t.to_dict() for t in transactions]), 200
        
    except Exception as e:
        app.logger.error(f"Get transactions error: {str(e)}")
        return jsonify({'detail': 'Failed to get transactions'}), 500

# Summary endpoints
@app.route('/api/summary', methods=['POST'])
def create_summary():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        data = request.get_json()
        required_fields = ['month', 'year', 'spending', 'savings']
        
        if not data or not all(k in data for k in required_fields):
            return jsonify({'detail': 'Missing required fields'}), 400
        
        # Check if summary already exists for this month/year
        existing_summary = Summary.query.filter_by(
            user_id=user_id, 
            month=data['month'], 
            year=data['year']
        ).first()
        
        if existing_summary:
            return jsonify({'detail': 'Summary already exists for this month and year'}), 400
        
        new_summary = Summary(
            user_id=user_id,
            month=data['month'],
            year=data['year'],
            spending=data['spending'],
            savings=data['savings']
        )
        
        db.session.add(new_summary)
        db.session.commit()
        
        return jsonify(new_summary.to_dict()), 201
        
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Summary creation error: {str(e)}")
        return jsonify({'detail': 'Failed to create summary'}), 500

@app.route('/api/summary', methods=['GET'])
def get_summaries():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        summaries = Summary.query.filter_by(user_id=user_id).order_by(Summary.year.desc(), Summary.month.desc()).all()
        return jsonify([s.to_dict() for s in summaries]), 200
        
    except Exception as e:
        app.logger.error(f"Get summaries error: {str(e)}")
        return jsonify({'detail': 'Failed to get summaries'}), 500

@app.route('/api/summary/chart-data', methods=['GET'])
def get_chart_data():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        # Get summaries ordered by year and month (ascending for chronological order)
        summaries = Summary.query.filter_by(user_id=user_id).order_by(Summary.year.asc(), Summary.month.asc()).all()
        
        # Debug logging
        app.logger.info(f"Found {len(summaries)} summaries for user {user_id}")
        for summary in summaries:
            app.logger.info(f"Summary: {summary.month} {summary.year} - Spending: {summary.spending}, Savings: {summary.savings}")
        
        # Convert to chart data format
        chart_data = []
        month_order = ['January', 'February', 'March', 'April', 'May', 'June', 
                      'July', 'August', 'September', 'October', 'November', 'December']
        
        # Sort summaries by year and month number for proper chronological order
        def get_month_number(month_name):
            try:
                return month_order.index(month_name)
            except ValueError:
                return 0
        
        summaries_sorted = sorted(summaries, key=lambda s: (int(s.year), get_month_number(s.month)))
        
        for summary in summaries_sorted:
            # Convert month name to abbreviated form for chart display
            month_abbr = summary.month[:3] if len(summary.month) > 3 else summary.month
            
            chart_data.append({
                'month': month_abbr,
                'savings': summary.savings,
                'spendings': summary.spending
            })
        
        return jsonify(chart_data), 200
        
    except Exception as e:
        app.logger.error(f"Get chart data error: {str(e)}")
        return jsonify({'detail': 'Failed to get chart data'}), 500

# Portfolio endpoints
@app.route('/api/portfolio', methods=['POST'])
def create_portfolio():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        data = request.get_json()
        required_fields = ['surplus', 'luxury', 'total', 'non_mandatory', 'high', 'mid', 'low', 'l_trim', 'n_trim']
        
        if not data or not all(k in data for k in required_fields):
            return jsonify({'detail': 'Missing required fields'}), 400
        
        new_portfolio = Portfolio(
            user_id=user_id,
            surplus=data['surplus'],
            luxury=data['luxury'],
            total=data['total'],
            non_mandatory=data['non_mandatory'],
            high=data['high'],
            mid=data['mid'],
            low=data['low'],
            l_trim=data['l_trim'],
            n_trim=data['n_trim']
        )
        
        db.session.add(new_portfolio)
        db.session.commit()
        
        return jsonify(new_portfolio.to_dict()), 201
        
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Portfolio creation error: {str(e)}")
        return jsonify({'detail': 'Failed to create portfolio'}), 500

@app.route('/api/portfolio', methods=['GET'])
def get_portfolio():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        portfolio = Portfolio.query.filter_by(user_id=user_id).first()
        if not portfolio:
            return jsonify({'detail': 'Portfolio not found'}), 404
        
        return jsonify(portfolio.to_dict()), 200
        
    except Exception as e:
        app.logger.error(f"Get portfolio error: {str(e)}")
        return jsonify({'detail': 'Failed to get portfolio'}), 500

@app.route('/api/portfolio', methods=['PUT'])
def update_portfolio():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        data = request.get_json()
        if not data:
            return jsonify({'detail': 'No data provided'}), 400
        
        # Find existing portfolio
        portfolio = Portfolio.query.filter_by(user_id=user_id).first()
        if not portfolio:
            return jsonify({'detail': 'Portfolio not found'}), 404
        
        # Update fields if provided
        if 'category' in data:
            portfolio.category = data['category']
        if 'surplus' in data:
            portfolio.surplus = int(data['surplus'])
        if 'high' in data:
            portfolio.high = int(data['high'])
        if 'mid' in data:
            portfolio.mid = int(data['mid'])
        if 'low' in data:
            portfolio.low = int(data['low'])
        if 'chosen_assets' in data:
            portfolio.chosen_assets = data['chosen_assets']
        
        db.session.commit()
        
        return jsonify(portfolio.to_dict()), 200
        
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Portfolio update error: {str(e)}")
        return jsonify({'detail': 'Failed to update portfolio'}), 500

# Excel upload and categorization endpoint
@app.route('/api/upload-excel', methods=['POST'])
def upload_excel():
    try:
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'detail': 'Not authenticated'}), 401
        
        # Check if file is present
        if 'file' not in request.files:
            return jsonify({'detail': 'No file uploaded'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'detail': 'No file selected'}), 400
        
        # Check file extension
        if not (file.filename.endswith('.xlsx') or file.filename.endswith('.xls')):
            return jsonify({'detail': 'Only Excel files (.xlsx, .xls) are allowed'}), 400
        
        # Read Excel file
        try:
            df = pd.read_excel(file)
        except Exception as e:
            return jsonify({'detail': f'Error reading Excel file: {str(e)}'}), 400
        
        # Validate required columns
        required_columns = ['Date', 'Description', 'Withdrawal', 'Deposit', 'Balance']
        missing_columns = [col for col in required_columns if col not in df.columns]
        if missing_columns:
            return jsonify({
                'detail': f'Missing required columns: {", ".join(missing_columns)}. Required columns: {", ".join(required_columns)}'
            }), 400
        
        # Process transactions
        categorized_transactions = []
        total_spending = 0
        total_income = 0
        opening_balance = 0
        current_month = None
        current_year = None
        
        # Sort by date to get the correct opening balance
        df_sorted = df.sort_values('Date')
        
        for index, row in df_sorted.iterrows():
            try:
                # Extract transaction data
                description = str(row['Description']).strip()
                transaction_date = pd.to_datetime(row['Date']).date()
                
                # Handle withdrawal and deposit amounts
                withdrawal = float(row['Withdrawal']) if pd.notna(row['Withdrawal']) else 0.0
                deposit = float(row['Deposit']) if pd.notna(row['Deposit']) else 0.0
                balance = float(row['Balance']) if pd.notna(row['Balance']) else 0.0
                
                # Get opening balance from first row
                if index == df_sorted.index[0]:
                    opening_balance = balance - deposit + withdrawal  # Opening balance before first transaction
                
                # Determine transaction type and amount
                if withdrawal > 0:
                    transaction_type = "Withdraw"
                    amount = withdrawal
                elif deposit > 0:
                    transaction_type = "Deposit"
                    amount = deposit
                else:
                    # Skip rows with no transaction amount
                    continue
                
                # Categorize transaction
                categorization = categorize_transaction(description)
                category = categorization['category']
                confidence = categorization['confidence']
                justification = categorization['justification']
                
                # Calculate spending and income
                if transaction_type == "Withdraw":
                    total_spending += amount
                else:
                    total_income += amount
                
                # Set current month and year (use first transaction's date)
                if current_month is None:
                    current_month = transaction_date.strftime('%B')
                    current_year = str(transaction_date.year)
                
                # Create transaction object
                transaction_data = {
                    'description': description,
                    'amount': amount,
                    'type': transaction_type,
                    'date': transaction_date.isoformat(),
                    'category': category,
                    'confidence': confidence,
                    'justification': justification,
                    'withdrawal': withdrawal,
                    'deposit': deposit,
                    'balance': balance
                }
                
                categorized_transactions.append(transaction_data)
                
            except Exception as e:
                app.logger.error(f"Error processing row {index}: {str(e)}")
                continue
        
        if not categorized_transactions:
            return jsonify({'detail': 'No valid transactions found in the file'}), 400
        
        # Calculate total savings using the formula: (opening balance + income) - total_spending
        total_savings = (opening_balance + total_income) - total_spending
        
        # Save transactions to database
        saved_transactions = []
        for trans_data in categorized_transactions:
            try:
                new_transaction = Transaction(
                    user_id=user_id,
                    desc=trans_data['description'],
                    amount=int(trans_data['amount']),
                    type=TransactionType(trans_data['type']),
                    date=datetime.strptime(trans_data['date'], '%Y-%m-%d').date(),
                    category=TransactionCategory(trans_data['category'])
                )
                
                db.session.add(new_transaction)
                db.session.flush()  # Get the ID without committing
                
                saved_transactions.append({
                    'transaction_id': new_transaction.transaction_id,
                    'description': trans_data['description'],
                    'amount': trans_data['amount'],
                    'type': trans_data['type'],
                    'date': trans_data['date'],
                    'category': trans_data['category'],
                    'confidence': trans_data['confidence'],
                    'justification': trans_data['justification'],
                    'withdrawal': trans_data['withdrawal'],
                    'deposit': trans_data['deposit'],
                    'balance': trans_data['balance']
                })
                
            except Exception as e:
                app.logger.error(f"Error saving transaction: {str(e)}")
                continue
        
        # Create or update summary
        summary_data = None
        try:
            # Check if summary already exists for this month/year
            existing_summary = Summary.query.filter_by(
                user_id=user_id,
                month=current_month,
                year=current_year
            ).first()
            
            if existing_summary:
                # Update existing summary with new calculated values
                existing_summary.spending = int(total_spending)
                existing_summary.savings = int(total_savings)
                summary_data = existing_summary.to_dict()
            else:
                # Create new summary
                new_summary = Summary(
                    user_id=user_id,
                    month=current_month,
                    year=current_year,
                    spending=int(total_spending),
                    savings=int(total_savings)
                )
                db.session.add(new_summary)
                db.session.flush()
                summary_data = new_summary.to_dict()
            
        except Exception as e:
            app.logger.error(f"Error creating/updating summary: {str(e)}")
            summary_data = {
                'error': 'Failed to create summary',
                'spending': int(total_spending),
                'savings': int(total_savings),
                'month': current_month,
                'year': current_year
            }
        
        # Commit all changes
        db.session.commit()
        
        # Return response
        return jsonify({
            'message': 'File processed successfully',
            'transactions': saved_transactions,
            'summary': summary_data,
            'statistics': {
                'total_transactions': len(saved_transactions),
                'total_spending': int(total_spending),
                'total_income': int(total_income),
                'opening_balance': int(opening_balance),
                'total_savings': int(total_savings),
                'savings_calculation': f'({int(opening_balance)} + {int(total_income)}) - {int(total_spending)} = {int(total_savings)}',
                'month': current_month,
                'year': current_year
            }
        }), 200
        
    except Exception as e:
        db.session.rollback()
        app.logger.error(f"Excel upload error: {str(e)}")
        return jsonify({'detail': f'Error processing file: {str(e)}'}), 500

# Health check endpoint
@app.route('/api/health', methods=['GET'])
def health_check():
    return jsonify({'status': 'healthy', 'message': 'Finmate API is running'}), 200

# Error handlers
@app.errorhandler(404)
def not_found(error):
    return jsonify({'detail': 'Endpoint not found'}), 404

@app.errorhandler(500)
def internal_error(error):
    db.session.rollback()
    return jsonify({'detail': 'Internal server error'}), 500

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=8080)
