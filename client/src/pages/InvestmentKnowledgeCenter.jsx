import React, { use } from "react";
import "../assets/knowledge.css"
import { useNavigate } from "react-router-dom";

const InvestmentKnowledgeCenter = () => {
    const navigate = useNavigate();
  const data = [
    {
      title: <u>Credit Score</u>,
      desc: "A number representing creditworthiness based on financial history.",
      video: "https://www.youtube.com/embed/71iaNlskCc0",
    },
    {
      title: <u>RD (Recurring Deposit)</u>,
      desc: "A savings option where you deposit a fixed amount monthly and earn interest.",
      video: "https://www.youtube.com/embed/PgXyNdWnkik",
    },
    {
      title: <u>Mutual Funds</u>,
      desc: "An investment vehicle pooling money to invest in diversified securities.",
      video: "https://www.youtube.com/embed/PbldLCsspgE",
    },
    {
      title: <u>FD (Fixed Deposit)</u>,
      desc: "A financial instrument where you deposit money for a fixed period and earn interest.",
      video: "https://www.youtube.com/embed/r3JAa9ztDYA",
    },
    {
      title: <u>Stock Market</u>,
      desc: "A platform where shares of publicly listed companies are bought and sold.",
      video: "https://www.youtube.com/embed/p7HKvqRI_Bo",
    },
    {
       title: <u>Index Funds</u>,
       desc: "Passive investment funds that track market indices like Nifty 50 or S&P 500, offering low-cost diversification with consistent long-term returns.",
       video: "https://www.youtube.com/embed/sbaMMXSAnT0",
    },
    {
      title: <u>Debt Funds</u>,
      desc: "Mutual funds that invest in fixed-income securities like government bonds and corporate debentures, providing stable returns with lower risk than equity.",
      video: "https://www.youtube.com/embed/7jLip-C8SQs",
    },
    {
      title: <u>Smallcase Portfolios</u>,
      desc: "Thematic investment portfolios of stocks and ETFs based on ideas like 'Digital India' or 'Clean Energy', offering direct ownership with professional management.",
    video: "https://www.youtube.com/embed/H213DbTyDrU&t=92s",
    },
    {
    title: <u>Crypto</u>,
    desc: "Digital currencies like Bitcoin and Ethereum that operate on blockchain technology, offering high growth potential with significant volatility and regulatory risks.",
    video: "https://www.youtube.com/embed/Zoz9gvhLgpM",
    },
  ];

  return (
    <div className="p-10 bg-gray-50 min-h-screen">
      <h1 className="text-4xl font-bold text-center mb-10 text-[#8884d8]">
           <b><u>Investment Knowledge Center</u></b>
      </h1>

      {/* Horizontal Scroll Section */}
      <div className="flex overflow-x-auto space-x-8 scrollbar-hide pb-6 px-4">
        {data.map((item, index) => (
          <div
            key={index}
            className="min-w-[400px] max-w-[400px] bg-white rounded-3xl shadow-lg p-6 flex-shrink-0 hover:shadow-2xl transition-transform transform hover:scale-105 duration-300"
          >
            <h2 className="text-2xl font-semibold mb-3 text-[#8884d8] decoration-none">
              {item.title}
            </h2>
            <p className="text-gray-600 mb-5 text-lg leading-relaxed">
              {item.desc}
            </p>
            <div className="aspect-video w-full">
              <iframe
                className="w-full h-full rounded-lg"
                src={item.video}
                title={item.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              ></iframe>
            </div>
          </div>
        ))}
      </div>
      <div>
        <button className="bg-[#8884d8] p-5 rounded-xl" onClick={()=>{
            navigate("/dashboard")
        }}>Go back to Dashboard!</button>
      </div>
    </div>
  );
};

export default InvestmentKnowledgeCenter;