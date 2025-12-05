# Finmate Backend API

A Flask-based REST API for the Finmate financial management application.

## Features

- User authentication (register, login, logout)
- SQLite database with SQLAlchemy ORM
- CORS support for frontend integration
- Session-based authentication
- Input validation and error handling

## Setup

1. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

2. **Run the application:**
   ```bash
   python app.py
   ```

   The API will be available at `http://localhost:8080`

## API Endpoints

### Authentication

- `POST /api/auth/register` - Register a new user
- `POST /api/auth/login` - Login user
- `POST /api/auth/logout` - Logout user
- `GET /api/auth/me` - Get current user info

### Risk Profile

- `POST /api/risk-profile` - Create risk profile
- `GET /api/risk-profile` - Get user's risk profile

### Transactions

- `POST /api/transactions` - Create a new transaction
- `GET /api/transactions` - Get user's transactions

### Summary

- `POST /api/summary` - Create monthly/yearly summary
- `GET /api/summary` - Get user's summaries

### Portfolio

- `POST /api/portfolio` - Create portfolio allocation
- `GET /api/portfolio` - Get user's portfolio

### Health Check

- `GET /api/health` - API health status

## Database

The application uses SQLite database (`finmate.db`) with the following tables:

- **users**: Stores user information (id, name, email, password_hash, created_at)
- **risk_profile**: Stores user risk assessment (risk_id, user_id, age, monthly_income, EMI_burden, dependants, employment_type, risk_score, risk_category)
- **transaction**: Stores financial transactions (transaction_id, user_id, desc, amount, type, date, category)
- **summary**: Stores monthly/yearly summaries (id, user_id, month, year, spending, savings)
- **portfolio**: Stores portfolio allocations (id, user_id, surplus, luxury, total, non_mandatory, high, mid, low, l_trim, n_trim)

## Environment Variables

Create a `.env` file in the server directory with:

```
SECRET_KEY=your-secret-key-here
DATABASE_URL=sqlite:///finmate.db
FLASK_ENV=development
```

## Frontend Integration

The API is configured to work with the React frontend running on:
- `http://localhost:5173` (Vite default)
- `http://localhost:3000` (React default)

Make sure your frontend is making requests to `http://localhost:8080/api/...`
