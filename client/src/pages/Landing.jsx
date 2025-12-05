import React from "react";
import SaveMore from '../assets/SaveMore.png'

const Landing = () => {
  return (
    <div className="finadvisor-page">
      {/* Header */}
      <header className="finadvisor-header">
        <div className="container header-container">
          <div className="logo">
            <span className="gradient-text font-mono font-bold text-[2vw]">FinMate</span>
          </div>
          <nav>
            <ul className="nav-list">
              {/* <li><a href="#features" className="nav-link">Features</a></li>
              <li><a href="#how-it-works" className="nav-link">How It Works</a></li> */}
              <li><a href="/login" className="nav-link cta">Login</a></li>
            </ul>
          </nav>
        </div>
      </header>

      <div className="w-full">
        <img src={SaveMore} alt="" />
      </div>

      {/* Hero Section */}
      <section className="hero">
        <div className="hero-container">
          <div className="hero-text-section">
            <h1 className="hero-title">
              Know Your <span className="highlight">Money</span>,  
              <br /> Shape Your <span className="highlight">Future</span>
            </h1>
            <p className="hero-text">
              Manage your finances smarter — track expenses, discover insights, 
              and receive AI-driven investment suggestions that fit your goals.
            </p>
            <a href="/login" className="hero-btn">Get Started</a>
          </div>
          <div className="hero-image-section">
            <img
              src="https://images.unsplash.com/photo-1605902711622-cfb43c4437b5?auto=format&fit=crop&w=1200&q=80"
              alt="Finance dashboard illustration"
              className="hero-image"
            />
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="features">
        <div className="container">
          <h2 className="section-title">Our Services</h2>
          <div className="feature-grid">
            <div className="feature-box">
              <h3 className="feature-title">Auto Categorization</h3>
              <p className="feature-text">
                Upload your bank statement and let FinMate automatically group 
                your expenses into smart categories for better tracking.
              </p>
            </div>

            <div className="feature-box">
              <h3 className="feature-title">Advisory & Surplus Insights</h3>
              <p className="feature-text">
                Visualize where your money goes, cut down non-essential expenses, 
                and find how much you can save each month effortlessly.
              </p>
            </div>

            <div className="feature-box">
              <h3 className="feature-title">Personalized Portfolio</h3>
              <p className="feature-text">
                Take a quick risk assessment and get investment 
                recommendations suited to your comfort and goals.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="footer">
        <div className="container">
          <p>&copy; 2025 <b>FinMate</b>. Smart Finance. Smarter You.</p>
        </div>
      </footer>
    </div>
  );
};

export default Landing;