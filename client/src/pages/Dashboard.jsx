import React, { useState, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import {FaTrash, FaLock} from 'react-icons/fa'
import {AuthContext} from '../context/authContext'
import ConsistencyChamp from "../assets/consistencyChamp.png"
import GrowthGuru from '../assets/growthGuru.png'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from "recharts";

const Dashboard = () => {
  const { currentUser, logout, setCurrentUser } = useContext(AuthContext);
  const navigate = useNavigate();

  const [file, setFile] = useState(null);
  const [surplus, setSurplus] = useState(() => {
    const riskData = localStorage.getItem('riskAppetiteData');
    if (riskData) {
      const parsed = JSON.parse(riskData);
      return parsed.trim_data?.total_trim || 0;
    }
    return 0;
  });
  const [luxury, setLuxury] = useState(() => {
    const riskData = localStorage.getItem('riskAppetiteData');
    if (riskData) {
      const parsed = JSON.parse(riskData);
      return parsed.trim_data?.luxury_trim_pct || 50;
    }
    return 50;
  });
  const [nonMandatory, setNonMandatory] = useState(() => {
    const riskData = localStorage.getItem('riskAppetiteData');
    if (riskData) {
      const parsed = JSON.parse(riskData);
      return parsed.trim_data?.nonmand_trim_pct || 50;
    }
    return 50;
  });
  const [uploadResults, setUploadResults] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [localStorageData, setLocalStorageData] = useState(() => {
    const saved = localStorage.getItem('finmateData');
    return saved ? JSON.parse(saved) : [];
  });
  const [chartData, setChartData] = useState([]);
  const [isLoadingChart, setIsLoadingChart] = useState(false);
  
  // Badge states
  const [badgeStates, setBadgeStates] = useState({
    growthGuru: false,
    consistencyChamp: false
  });

  // Tooltip popup state
  const [showTooltip, setShowTooltip] = useState(false);
  const [tooltipMessage, setTooltipMessage] = useState('');

  // Colors for pie chart categories
  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D'];

  // Function to show tooltip popup
  const showTooltipPopup = (message) => {
    setTooltipMessage(message);
    setShowTooltip(true);
    setTimeout(() => {
      setShowTooltip(false);
    }, 3000); // Hide after 3 seconds
  };

  // Function to check badge conditions
  const checkBadgeConditions = (data) => {
    if (!data || data.length < 2) {
      setBadgeStates({
        growthGuru: false,
        consistencyChamp: false
      });
      return;
    }

    // Check GrowthGuru: 2+ months with increasing savings
    let growthGuru = false;
    if (data.length >= 2) {
      const sortedData = [...data].sort((a, b) => new Date(a.month + ' ' + a.year) - new Date(b.month + ' ' + b.year));
      const secondMonth = sortedData[1];
      const firstMonth = sortedData[0];
      
      // Check if both months have valid savings data
      if (secondMonth.savings !== undefined && firstMonth.savings !== undefined && 
          secondMonth.savings > firstMonth.savings) {
        growthGuru = true;
      }
    }

    // Check ConsistencyChamp: 3+ months
    const consistencyChamp = data.length >= 3;

    setBadgeStates({
      growthGuru,
      consistencyChamp
    });
  };

  // Process category data for pie chart
  const getCategoryData = (transactions) => {
    if (!transactions || transactions.length === 0) return [];
    
    const categoryTotals = {};
    transactions.forEach(transaction => {
      const category = transaction.category;
      const amount = transaction.amount;
      
      if (categoryTotals[category]) {
        categoryTotals[category] += amount;
      } else {
        categoryTotals[category] = amount;
      }
    });

    return Object.entries(categoryTotals).map(([category, amount], index) => ({
      name: category,
      value: amount,
      color: COLORS[index % COLORS.length]
    }));
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile && (selectedFile.type === "text/csv" || selectedFile.name.endsWith(".xlsx"))) {
      setFile(selectedFile);
    } else {
      alert("Please upload a valid CSV or Excel file.");
    }
  };

  const handleDeleteFile = () => {
    setFile(null);
  };

  const handleAnalyze = async () => {
    if (!file) {
      alert("Please select a file first");
      return;
    }

    setIsUploading(true);
    setUploadResults(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('http://localhost:8080/api/upload-excel', {
        method: 'POST',
        body: formData,
        credentials: 'include' // Include cookies for authentication
      });

      const result = await response.json();

      if (response.ok) {
        setUploadResults(result);
        
        // Save to localStorage
        const newData = {
          month: result.statistics.month,
          year: result.statistics.year,
          spending: result.statistics.total_spending,
          savings: result.statistics.total_savings,
          transactions: result.transactions,
          timestamp: new Date().toISOString()
        };
        
        const updatedData = [...localStorageData, newData];
        setLocalStorageData(updatedData);
        localStorage.setItem('finmateData', JSON.stringify(updatedData));
        
        showTooltipPopup(`File processed successfully! ${result.statistics.total_transactions} transactions categorized.`);
      } else {
        showTooltipPopup(`Error: ${result.detail}`);
      }
    } catch (error) {
      console.error('Upload error:', error);
      showTooltipPopup('Error uploading file. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  // Check if user has risk profile
  const hasRiskProfile = currentUser?.has_risk_profile || false;

  // Fetch chart data from API
  const fetchChartData = async () => {
    setIsLoadingChart(true);
    try {
      const response = await fetch('http://localhost:8080/api/summary/chart-data', {
        method: 'GET',
        credentials: 'include' // Include cookies for authentication
      });

      if (response.ok) {
        const data = await response.json();
        console.log('Chart data received:', data);
        setChartData(data);
      } else {
        console.error('Failed to fetch chart data');
        // Fallback to empty array if API fails
        setChartData([]);
      }
    } catch (error) {
      console.error('Error fetching chart data:', error);
      setChartData([]);
    } finally {
      setIsLoadingChart(false);
    }
  };

  // Refresh user data to get updated risk profile status
  const refreshUserData = async () => {
    try {
      const response = await fetch('http://localhost:8080/api/auth/me', {
        method: 'GET',
        credentials: 'include'
      });
      
      if (response.ok) {
        const userData = await response.json();
        setCurrentUser(userData); // Update the current user context
      }
    } catch (error) {
      console.error('Error refreshing user data:', error);
    }
  };

  // Fetch chart data and refresh user data on component mount
  React.useEffect(() => {
    fetchChartData();
    refreshUserData();
  }, []);

  // Refresh data when component becomes visible (returning from risk appetite form)
  React.useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        refreshUserData();
        fetchChartData();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Calculate dynamic surplus based on current slider values
  const calculateDynamicSurplus = () => {
    const riskData = localStorage.getItem('riskAppetiteData');
    if (riskData) {
      const parsed = JSON.parse(riskData);
      if (parsed.trim_data) {
        // Get the original luxury and nonmandatory spending amounts
        const originalLuxury = parsed.trim_data.luxury_trim_value / (parsed.trim_data.luxury_trim_pct / 100);
        const originalNonmandatory = parsed.trim_data.nonmand_trim_value / (parsed.trim_data.nonmand_trim_pct / 100);
        
        // Calculate new trim values based on current slider percentages
        const newLuxuryTrim = originalLuxury * (luxury / 100);
        const newNonmandatoryTrim = originalNonmandatory * (nonMandatory / 100);
        
        // Return new total trim
        return newLuxuryTrim + newNonmandatoryTrim;
      }
    }
    return 0;
  };

  // Update surplus whenever sliders change
  React.useEffect(() => {
    const newSurplus = calculateDynamicSurplus();
    setSurplus(newSurplus);
  }, [luxury, nonMandatory]);

  // Check badge conditions when chart data changes
  React.useEffect(() => {
    checkBadgeConditions(chartData);
  }, [chartData]);

  // Listen for storage changes to update sliders when risk appetite data is updated
  React.useEffect(() => {
    const handleStorageChange = () => {
      const riskData = localStorage.getItem('riskAppetiteData');
      if (riskData) {
        const parsed = JSON.parse(riskData);
        if (parsed.trim_data) {
          setLuxury(parsed.trim_data.luxury_trim_pct || 50);
          setNonMandatory(parsed.trim_data.nonmand_trim_pct || 50);
          setSurplus(parsed.trim_data.total_trim || 0);
        }
      } else {
        // If risk data is cleared, reset to defaults
        setLuxury(50);
        setNonMandatory(50);
        setSurplus(0);
      }
      
      // Check if user data has been updated with has_risk_profile
      const userData = localStorage.getItem('user');
      if (userData) {
        const parsedUser = JSON.parse(userData);
        if (parsedUser.has_risk_profile) {
          // Update the current user in context to trigger re-render
          setCurrentUser(parsedUser);
        }
      }
      
      // Update localStorage data if it exists
      const saved = localStorage.getItem('finmateData');
      setLocalStorageData(saved ? JSON.parse(saved) : []);
    };

    // Listen for storage events
    window.addEventListener('storage', handleStorageChange);
    
    // Also check on component mount
    handleStorageChange();

    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [setCurrentUser]);

  // Handle locked element clicks
  const handleLockedClick = () => {
    if (!hasRiskProfile) {
      navigate("/risk_profile");
    }
  };

  const handleNavigateToPortfolio = () => {
    navigate("/personalised-portfolio")
  }

  const handlenavigateToKnowledge = () => {
    navigate("/knowledge-center")
  }
  
  return (
    <div className='main-dashboard max-w-screen max-h-screen bg-gray-200'>
      <div className="navbar w-full flex items-center justify-between p-5  text-white">
        <div className="left text-[2vw] font-bold text-black font-mono">{currentUser && <h1>&#10022; Welcome, {currentUser.name}!</h1>}</div>
        <div className="right text-black">
          {currentUser && (
            <button 
              onClick={handleLogout}
              className="bg-[#8884d8] cursor-pointer hover:bg-[#8884d8] text-white px-4 py-2 rounded-lg transition-colors"
            >
              Logout
            </button>
          )}
        </div>
      </div>
      <div className="main flex flex-col h-[calc(100vh-75px)] p-5 gap-5">
        <div className="up flex-2 flex w-full gap-5">
          <div className="upload flex-2 bg-white rounded-2xl p-6 flex flex-col shadow-md max-h-[40vh] overflow-y-auto">
            {!file ? (
              <>
                <label
                  htmlFor="file-upload"
                  className="cursor-pointer bg-[#82ca9d] w-fit text-black px-4 py-2 rounded-lg shadow "
                >
                  Upload Excel/CSV
                </label>
                <input
                  id="file-upload"
                  type="file"
                  accept=".csv, .xlsx"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <p className="text-sm text-gray-600 mt-2">
                  Upload an Excel file with columns: Date, Description, Withdrawal, Deposit, Balance
                </p>
              </>
            ) : (
              <div className="space-y-4">
                <div className="flex gap-3 items-center justify-between">
                  <p className="text-gray-800 font-medium">{file.name}</p>
                  <div className="flex gap-3">
                    <button
                      onClick={handleAnalyze}
                      disabled={isUploading}
                      className={`px-4 py-1 rounded-lg cursor-pointer ${
                        isUploading 
                          ? 'bg-gray-400 text-gray-600 cursor-not-allowed' 
                          : 'bg-[#82ca9d] text-black'
                      }`}
                    >
                      {isUploading ? 'Processing...' : 'Analyze'}
                    </button>
                    <button
                      onClick={handleDeleteFile}
                      className="text-black text-lg transition cursor-pointer"
                      title="Remove file"
                    >
                      <FaTrash />
                    </button>
                  </div>
                </div>

                {/* Upload Results */}
                {uploadResults && (
                  <div className="border-t pt-4">
                    <h3 className="font-semibold text-gray-800 mb-2">Analysis Results</h3>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="font-medium">Total Transactions:</span>
                        <span className="ml-2">{uploadResults.statistics.total_transactions}</span>
                      </div>
                      <div>
                        <span className="font-medium">Total Spending:</span>
                        <span className="ml-2">₹{uploadResults.statistics.total_spending}</span>
                      </div>
                      <div>
                        <span className="font-medium">Total Savings:</span>
                        <span className="ml-2">₹{uploadResults.statistics.total_savings}</span>
                      </div>
                      <div>
                        <span className="font-medium">Month:</span>
                        <span className="ml-2">{uploadResults.statistics.month} {uploadResults.statistics.year}</span>
                      </div>
                    </div>
                    
                    {/* Sample Transactions */}
                    {uploadResults.transactions && uploadResults.transactions.length > 0 && (
                      <div className="mt-4">
                        <h4 className="font-medium text-gray-700 mb-2">Sample Transactions:</h4>
                        <div className="max-h-32 overflow-y-auto space-y-1">
                          {uploadResults.transactions.slice(0, 5).map((transaction, index) => (
                            <div key={index} className="text-xs bg-gray-50 p-2 rounded">
                              <div className="flex justify-between">
                                <span className="font-medium">{transaction.description}</span>
                                <span className="text-gray-600">
                                  {transaction.type === 'Withdraw' ? '-' : '+'}₹{transaction.amount}
                                </span>
                              </div>
                              <div className="text-gray-500">
                                {transaction.category} ({Math.round(transaction.confidence * 100)}% confidence)
                              </div>
                              <div className="text-gray-400 text-xs mt-1">
                                Balance: ₹{transaction.balance}
                              </div>
                            </div>
                          ))}
                          {uploadResults.transactions.length > 5 && (
                            <p className="text-xs text-gray-500 text-center">
                              ... and {uploadResults.transactions.length - 5} more transactions
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                
                {/* Historical Data from localStorage */}
                {localStorageData.length > 0 && (
                  <div className="border-t pt-4 mt-4">
                    <h4 className="font-medium text-gray-700 mb-2">Historical Data:</h4>
                    <div className="max-h-24 overflow-y-auto space-y-1">
                      {localStorageData.slice(-3).map((data, index) => (
                        <div key={index} className="text-xs bg-blue-50 p-2 rounded">
                          <div className="flex justify-between">
                            <span className="font-medium">{data.month} {data.year}</span>
                            <span className="text-gray-600">
                              Spend: ₹{data.spending} | Save: ₹{data.savings}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          
          {/* Pie Chart Section */}
          <div className="pie-chart flex-1 bg-white rounded-2xl p-6 flex flex-col shadow-md max-h-[50vh]">
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Transaction Categories</h3>
            {uploadResults && uploadResults.transactions && uploadResults.transactions.length > 0 ? (
              <div className="flex-1 flex items-center justify-center">
                <ResponsiveContainer width="90%" height="100%">
                  <PieChart>
                    <Pie
                      data={getCategoryData(uploadResults.transactions)}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {getCategoryData(uploadResults.transactions).map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => `₹${value}`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-gray-500">
                <p className="text-center">
                  Upload and analyze a file to see<br />
                  transaction category breakdown
                </p>
              </div>
            )}
          </div>
          
          <div 
            className={`trim flex-2 bg-white rounded-2xl p-5 flex flex-col gap-3 shadow-md relative transition-all duration-200 ${
              !hasRiskProfile ? 'cursor-pointer opacity-60 hover:opacity-80 hover:shadow-lg' : ''
            }`}
            onClick={!hasRiskProfile ? handleLockedClick : undefined}
          >
            {!hasRiskProfile && (
              <div className="absolute inset-0 bg-gray-100 bg-opacity-80 rounded-2xl flex items-center justify-center z-10">
                <div className="text-center">
                  <FaLock className="text-4xl text-[#82ca9d] mx-auto mb-2" />
                  <p className="text-gray-600 font-medium">Complete Risk Profile to Unlock</p>
                  <p className=" text-xl text-[#82ca9d] mt-1">Personalized Trim Recommendations</p>
                </div>
              </div>
            )}
            
            <h2 className="text-lg font-semibold text-gray-800 mb-2 flex items-center gap-2">
              Trim Settings
              {!hasRiskProfile && <FaLock className="text-gray-400" />}
            </h2>

            {/* Luxury / Discretionary Slider */}
            <div className="flex flex-col">
              <label className="text-gray-700 font-medium mb-1">
                Luxury / Discretionary: <span className="text-[#82ca9d]">{Math.round(luxury)}</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={luxury}
                onChange={(e) => setLuxury(Number(e.target.value))}
                className={`w-full accent-[#82ca9d] ${!hasRiskProfile ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                disabled={!hasRiskProfile}
              />
            </div>

            {/* Non-Mandatory Slider */}
            <div className="flex flex-col">
              <label className="text-gray-700 font-medium mb-1">
                Non-Mandatory: <span className="text-[#8884d8]">{nonMandatory}</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={nonMandatory}
                onChange={(e) => setNonMandatory(Number(e.target.value))}
                className={`w-full accent-[#8884d8] ${!hasRiskProfile ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                disabled={!hasRiskProfile}
              />
            </div>

            <h1 className='text-[2vw] font-semibold'>Monthly Surplus: ₹{Math.round(surplus)}</h1>
          </div>
        </div>
        <div className="down flex-2 flex gap-5">
          <div 
            className={`left flex flex-col items-center justify-between py-15 px-5 flex-2 bg-white rounded-2xl relative transition-all duration-200 ${
              !hasRiskProfile ? 'cursor-pointer opacity-60 hover:opacity-80 hover:shadow-lg' : 'cursor-pointer hover:shadow-lg'
            }`}
            onClick={!hasRiskProfile ? handleLockedClick : undefined}
          >
            {!hasRiskProfile && (
              <div className="absolute inset-0 bg-gray-100 bg-opacity-80 rounded-2xl flex items-center justify-center z-10">
                <div className="text-center">
                  <FaLock className="text-4xl text-[#8884d8] mx-auto mb-2" />
                  <p className="text-gray-600 font-medium">Complete Risk Profile to Unlock</p>
                  <p className="text-xl text-[#8884d8] mt-1">Personalized Portfolio</p>
                </div>
              </div>
            )}
            <h1 className='text-[1.5vw] text-center flex text-white py-3 rounded-xl items-center gap-3 font-mono font-bold bg-[#8884d8]' onClick={handleNavigateToPortfolio}>
              View your Personalized portfolio!
              {!hasRiskProfile && <FaLock className="text-gray-400" />}
            </h1>
            <h1 onClick={handlenavigateToKnowledge} className='text-[1.5vw] text-center flex items-center bg-[#82ca9d] p-5 rounded-xl gap-3 font-mono font-bold'>Explore our Knowledge Center</h1>
          </div>
          <div className="right flex-5 bg-white rounded-2xl flex items-center justify-between p-3">
            {isLoadingChart ? (
              <div className="flex items-center justify-center w-full h-full">
                <p className="text-gray-500">Loading chart data...</p>
              </div>
            ) : chartData.length > 0 ? (
              <ResponsiveContainer height={250} width="80%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Legend />

                  <Line
                    type="monotone"
                    dataKey="savings"
                    stroke="#82ca9d"
                    strokeWidth={3}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="spendings"
                    stroke="#8884d8"
                    strokeWidth={3}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center w-full h-full">
                <p className="text-gray-500 text-center">
                  No data available.<br />
                  Upload and analyze files to see your spending trends.
                </p>
              </div>
            )}
             <div className="badges flex items-center flex-col space-y-4">
               <h1 className='text-2xl font-bold text-gray-700'>Badges</h1>
               
               {/* GrowthGuru Badge */}
               <div className="relative group">
                 <img 
                   src={GrowthGuru} 
                   alt="Growth Guru Badge" 
                   width={100}
                   className={`transition-all duration-300 ${
                     badgeStates.growthGuru 
                       ? 'grayscale-0 opacity-100' 
                       : 'grayscale opacity-50'
                   }`}
                 />
                 <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-2 bg-gray-800 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-10 max-w-48 text-center">
                   {badgeStates.growthGuru 
                     ? "🏆 Growth Guru: Increased savings for 2+ months!"
                     : "💡 Upload 2+ months with increasing savings to unlock"
                   }
                 </div>
               </div>

               {/* ConsistencyChamp Badge */}
               <div className="relative group">
                 <img 
                   src={ConsistencyChamp} 
                   alt="Consistency Champ Badge" 
                   width={100}
                   className={`transition-all duration-300 ${
                     badgeStates.consistencyChamp 
                       ? 'grayscale-0 opacity-100' 
                       : 'grayscale opacity-50'
                   }`}
                 />
                 <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-2 bg-gray-800 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-10 max-w-48 text-center">
                   {badgeStates.consistencyChamp 
                     ? "🏆 Consistency Champ: Tracking finances for 3+ months!"
                     : "💡 Upload data for 3+ months to unlock"
                   }
                 </div>
               </div>
             </div>
          </div>
        </div>
      </div>

      {/* Tooltip Popup */}
      {showTooltip && (
        <div className="fixed bottom-4 right-4 z-50 animate-in slide-in-from-bottom-2 duration-300">
          <div className="bg-gray-800 text-white px-4 py-3 rounded-lg shadow-lg max-w-sm">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-green-400 rounded-full"></div>
              <p className="text-sm">{tooltipMessage}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Dashboard