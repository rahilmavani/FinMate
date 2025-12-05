import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

const RiskAppetite = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    age: "",
    income: "",
    dependents: "",
    employment: "",
    emergencyFund: "",
    horizon: "",
    volatility: "",
    growth: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    try {
      const response = await fetch('http://localhost:8080/api/risk-appetite/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include', // Include cookies for authentication
        body: JSON.stringify(formData)
      });

      if (response.ok) {
        const result = await response.json();
        
        // Store results in localStorage
        localStorage.setItem('riskAppetiteData', JSON.stringify({
          risk_result: result.risk_result,
          llm_advice: result.llm_advice,
          trim_data: result.trim_data,
          trim_advisory: result.trim_advisory,
          timestamp: new Date().toISOString()
        }));
        
        // Update user data to set has_risk_profile to true
        const currentUser = JSON.parse(localStorage.getItem('user'));
        if (currentUser) {
          currentUser.has_risk_profile = true;
          localStorage.setItem('user', JSON.stringify(currentUser));
        }
        
        // Navigate back to dashboard
        navigate('/');
      } else {
        const error = await response.json();
        alert(`Error: ${error.detail}`);
      }
    } catch (error) {
      console.error('Submission error:', error);
      alert('Error submitting form. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap');

        body {
          margin: 0;
          font-family: "Poppins", sans-serif;
          height: 100vh;
          overflow: hidden;
        }

        .container {
          display: flex;
          height: 100vh;
          overflow: hidden;
        }

        /* === Left Side (Fixed, Colored Section) === */
        .left-side {
          flex: 1;
          background-color: #8884d8; /* Your provided color */
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 40px;
        }

        .left-content {
          max-width: 400px;
        }

        .left-content h1 {
          font-size: 2rem;
          font-weight: 600;
          line-height: 1.5;
        }

        /* === Right Side (Scrollable Form) === */
        .right-side {
          flex: 1;
          display: flex;
          justify-content: center;
          align-items: flex-start;
          background: #ffffff;
          overflow-y: auto;
          padding-top: 40px;
          padding-bottom: 40px;
          scroll-behavior: smooth;
        }

        .form-box {
          width: 90%;
          max-width: 480px;
          background: transparent;
          padding: 45px;
        }

        h2 {
          text-align: center;
          color: #8884d8;
          margin-bottom: 30px;
          font-weight: 700;
          font-size: 2rem;
        }

        label {
          font-weight: 500;
          display: block;
          margin-top: 18px;
          color: #333;
        }

        input, select {
          width: 100%;
          padding: 12px;
          margin-top: 8px;
          border: 1px solid #d0d0e0;
          border-radius: 8px;
          font-size: 1rem;
          background: #fafafa;
          transition: border-color 0.2s ease;
        }

        input:focus, select:focus {
          border-color: #8884d8;
          outline: none;
          background: #fff;
        }

        button {
          width: 100%;
          padding: 14px;
          margin-top: 35px;
          background: #8884d8;
          color: #fff;
          border: none;
          border-radius: 8px;
          font-size: 1rem;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.3s ease, transform 0.2s ease;
        }

        button:hover {
          transform: translateY(-1px);
          opacity: 0.95;
        }

        /* === Responsive Design === */
        @media (max-width: 900px) {
          .container {
            flex-direction: column;
            height: auto;
            overflow: auto;
          }

          body {
            overflow: auto;
          }

          .left-side {
            height: 40vh;
          }

          .right-side {
            height: auto;
            overflow-y: visible;
            padding: 20px;
          }

          .form-box {
            width: 90%;
            padding: 30px;
          }

          h2 {
            font-size: 1.8rem;
          }
        }
      `}</style>

      <div className="container">
        {/* Left Side (Fixed) */}
        <div className="left-side">
          <div className="left-content">
            <h1>
              “Grow your wealth with confidence.<br />
              Let’s discover your financial risk appetite.”
            </h1>
          </div>
        </div>

        {/* Right Side (Scrollable Form) */}
        <div className="right-side">
          <div className="form-box">
            <h2>Risk Appetite Form</h2>
            <form onSubmit={handleSubmit}>
              <label>Age:</label>
              <input
                type="number"
                name="age"
                value={formData.age}
                onChange={handleChange}
                placeholder="Enter your age"
                required
              />

              <label>Monthly Income (₹):</label>
              <input
                type="number"
                name="income"
                value={formData.income}
                onChange={handleChange}
                placeholder="Enter your monthly income"
                required
              />

              <label>Dependents:</label>
              <input
                type="number"
                name="dependents"
                value={formData.dependents}
                onChange={handleChange}
                placeholder="Number of dependents"
              />

              <label>Employment Type:</label>
              <select
                name="employment"
                value={formData.employment}
                onChange={handleChange}
                required
              >
                <option value="">Select</option>
                <option value="Salaried">Salaried</option>
                <option value="Self-Employed">Self-Employed</option>
                <option value="Business">Business</option>
              </select>

              <label>Emergency Fund (months):</label>
              <input
                type="number"
                name="emergencyFund"
                value={formData.emergencyFund}
                onChange={handleChange}
                placeholder="Months of expenses covered"
              />

              <label>Investment Horizon (years):</label>
              <input
                type="number"
                name="horizon"
                value={formData.horizon}
                onChange={handleChange}
                placeholder="Investment duration"
              />

              <label>Volatility Tolerance:</label>
              <select
                name="volatility"
                value={formData.volatility}
                onChange={handleChange}
                required
              >
                <option value="">Select</option>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>

              <label>Growth Preference:</label>
              <select
                name="growth"
                value={formData.growth}
                onChange={handleChange}
                required
              >
                <option value="">Select</option>
                <option value="Slow">Slow</option>
                <option value="Balanced">Balanced</option>
                <option value="Rapid">Rapid</option>
              </select>

              <button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Processing...' : 'Submit'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </>
  );
};

export default RiskAppetite;