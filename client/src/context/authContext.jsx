import axios from "axios"
import { createContext, useState, useEffect } from "react"

export const AuthContext = createContext();

export const AuthContextProvider = ({children}) => {
    const [currentUser, setCurrentUser] = useState(
        JSON.parse(localStorage.getItem("user") ) || null
    );

    axios.defaults.withCredentials = true;
    axios.defaults.headers.common['Content-Type'] = 'application/json';

    // Function to clear user-specific data from localStorage
    // This prevents data leakage between different user sessions
    const clearUserData = () => {
        localStorage.removeItem('finmateData'); // File upload history
        localStorage.removeItem('riskAppetiteData'); // Risk profile data
        // Note: We keep 'user' data as it's managed by the auth context
    };

    const login = async (inputs) => {
        try {
            const res = await axios.post("http://localhost:8080/api/auth/login", inputs);
            
            // Clear any existing user data before setting new user
            clearUserData();
            
            setCurrentUser(res.data);
        } catch (error) {
            console.error('Login error:', error);
            console.error('Response data:', error.response?.data);
            console.error('Response status:', error.response?.status);
            throw error;
        }
    }

    const logout = async () => {
        try {
            await axios.post("http://localhost:8080/api/auth/logout");
        } catch (error) {
            console.error('Logout API error:', error);
        } finally {
            // Clear user data and set current user to null
            clearUserData();
            setCurrentUser(null);
        }
    }

    useEffect(()=>{
        localStorage.setItem("user", JSON.stringify(currentUser))
    }, [currentUser]);

    return(
        <AuthContext.Provider value={{currentUser, setCurrentUser, login, logout, clearUserData}}>
            {children}
        </AuthContext.Provider>
    );
}