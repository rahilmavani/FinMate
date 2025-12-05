import { useState, useContext} from "react"
import { useNavigate, Link } from "react-router-dom"
import {AuthContext} from '../context/authContext'
import axios from "axios"
import Bg from '../assets/bg.png'

const Register = () => {

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: ""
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

    // Validate passwords match
    if (formData.password !== formData.confirmPassword) {
      setErr("Passwords do not match");
      return;
    }

    try {
      const res = await axios.post("http://localhost:8080/api/auth/register", formData);
      // After successful registration, automatically log in
      // The login function will clear any existing user data
      await login({ email: formData.email, password: formData.password });
      navigate("/dashboard");
    } catch (err) {
      setErr(err.response?.data?.detail || "Registration Failed")
    }
  }

  return (
    <div className="flex items-center justify-center h-[100vh] w-[100vw] bg-blue-200">
      <div className="flex shadow-md w-full h-full">
        <div className="text bg-[#8884d8] p-10 text-white flex-3 flex flex-col items-center justify-center">
          {/* <h1 className="text-[2vw] font-bold">Finmate!</h1> */}
          {/* <p className="max-w-150">Lorem ipsum dolor sit amet consectetur adipisicing elit. Harum eius quis voluptates. Mollitia, omnis? Nulla, exercitationem officiis. Id, atque hic.</p> */}
          <img src={Bg} alt="" className=" object-cover" width={700}/>
        </div>
        <form className="register-form flex flex-col p-10 gap-2 flex-2 bg-white">
          <h1 className="text-[3vw] font-bold text-[#8884d8] font-mono">Create an account!</h1>
          <label className="text-[1.5vw] text-black">Full Name</label>
        <input 
          type="text" 
          name="name" 
          placeholder="Enter your Full Name" 
          onChange={handleChange}
          value={formData.name}
          required
          className="border-2 border-gray-400 p-2 rounded-l"
        />
        <label className="text-[1.5vw] text-black">Email</label>
        <input 
          type="email" 
          name="email" 
          placeholder="Enter your Email ID" 
          onChange={handleChange}
          value={formData.email}
          required
          className="border-2 border-gray-400 p-2 rounded-l"
        />
        <label className="text-[1.5vw] text-black">Password</label>
        <input 
          type="password" 
          name="password" 
          placeholder="Enter a password" 
          onChange={handleChange}
          value={formData.password}
          required
          className="border-2 border-gray-400 p-2 rounded-l"
        />
        <label className="text-[1.5vw] text-black">Confirm Password</label>
        <input 
          type="password" 
          name="confirmPassword" 
          placeholder="Confirm your password" 
          onChange={handleChange}
          value={formData.confirmPassword}
          required
          className="border-2 border-gray-400 p-2 rounded-l"
        />
        <button onClick={handleSubmit} className="w-full bg-[#8884d8] p-2 rounded-l text-white"> Submit </button>
        <p>Already have an account? <Link to={"/login"} className="text-[#8884d8] font-bold">Login</Link></p>
        {err && <p className="error-message">{err}</p>}
      </form>
      </div>
      
    </div>
  )
}

export default Register