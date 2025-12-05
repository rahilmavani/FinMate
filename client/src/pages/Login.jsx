import { useState, useContext} from "react"
import { useNavigate, Link } from "react-router-dom"
import {AuthContext} from '../context/authContext'
import Bg from '../assets/bg.png'

const Login = () => {

  const [formData, setFormData] = useState({
    email: "",
    password: ""
  })
  const [err, setErr] = useState("");
  const navigate = useNavigate();
  const {login} = useContext(AuthContext);

  const handleChange = (e) => {
    const {name, value} = e.target;
    setFormData(prevData => ({
      ...prevData,
      [name]: value
    }))
  }


  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr(null);

    try {
      await login(formData);
      navigate("/dashboard");
    } catch (err) {
      console.error('Login error in component:', err);
      console.error('Error response:', err.response);
      setErr(err.response?.data?.detail || err.response?.data || "Login Failed")
    }
  }

  return (
    <div className="flex items-center justify-center h-[100vh] w-[100vw] bg-blue-200">
      <div className="flex shadow-md w-full h-full">
        <div className="text bg-[#8884d8] p-10 text-white flex-3 flex flex-col items-center justify-center">
          {/* <h1 className="text-[5vw] font-bold">Finmate</h1> */}
          {/* <p className="max-w-150">Lorem ipsum dolor sit amet consectetur adipisicing elit. Harum eius quis voluptates. Mollitia, omnis? Nulla, exercitationem officiis. Id, atque hic.</p> */}
          <img src={Bg} alt="" className=" object-cover" width={700}/>
        </div>
        <form className="login-form flex flex-col p-10 gap-2 flex-2 bg-white">
        <h1 className="text-[3vw] font-bold text-[#8884d8] font-mono">Welcome Back</h1>
        <label className="text-[1.5vw] text-black">Email</label>
        <input 
          type="text" 
          name="email" 
          placeholder="Enter your Email" 
          onChange={handleChange}
          value={formData.email}
          required
          className="border-2 border-gray-400 p-2 rounded-l"
        />
        <label className="text-[1.5vw] text-black">Password</label>
        <input 
          type="password" 
          name="password" 
          placeholder="Enter your Password" 
          onChange={handleChange}
          value={formData.password}
          required
          className="border-2 border-gray-400 p-2 rounded-l"
        />
        <button onClick={handleSubmit} className="w-full bg-[#8884d8] p-2 rounded-l text-white"> Sign in </button>
        <p>Don't have an account? <Link to={"/register"} className="text-[#8884d8] font-bold">Sign up!</Link></p>
        {err && <p className="error-message">{err}</p>}
      </form>
      </div>
    </div>
  )
}

export default Login