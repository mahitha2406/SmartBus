import { useState } from "react";
import { BusFront, Mail, LockKeyhole, UserRound, Phone, ArrowRight } from "lucide-react";
import "./Auth.css";

const AUTH_URL = "http://localhost:5000/api/auth";

function Auth({ onAuthSuccess }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const update = (event) => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };

  const submit = async (event) => {
    event.preventDefault();
    setMessage("");
    setBusy(true);

    try {
      const response = await fetch(`${AUTH_URL}/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Something went wrong.");

      if (mode === "register") {
        setMessage("Account created! Please log in.");
        setMode("login");
        setForm({ name: "", email: form.email, password: "", phone: "" });
        return;
      }

      localStorage.setItem("smartbusToken", data.token);
      localStorage.setItem("smartbusUser", JSON.stringify(data.user));
      onAuthSuccess(data.user);
    } catch (error) {
      setMessage(error.message || "Unable to connect to SmartBus server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <div className="auth-brand"><span className="auth-brand-icon"><BusFront size={25} /></span><span>smart<span>bus.</span></span></div>
        <div className="auth-hero-copy">
          <span className="auth-kicker">SMART CAMPUS MOBILITY</span>
          <h1>Your ride.<br />Your route.<br /><em>Your time.</em></h1>
          <p>A smarter, smoother way to stay connected to your campus commute.</p>
        </div>
        <div className="auth-bottom-note">REAL-TIME CAMPUS TRANSPORT, REIMAGINED.</div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form-wrap">
          <div className="auth-mobile-brand"><BusFront size={22} /> smart<span>bus.</span></div>
          <span className="auth-kicker">WELCOME TO SMARTBUS</span>
          <h2>{mode === "login" ? "Welcome back." : "Create your account."}</h2>
          <p className="auth-subtitle">{mode === "login" ? "Sign in to continue to your campus dashboard." : "Register as a student to get started."}</p>

          <div className="auth-tabs">
            <button className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setMessage(""); }}>Login</button>
            <button className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setMessage(""); }}>Register</button>
          </div>

          <form onSubmit={submit} className="auth-form">
            {mode === "register" && <label><span>Full name</span><div className="auth-input"><UserRound size={18} /><input name="name" placeholder="Enter your name" value={form.name} onChange={update} required /></div></label>}
            <label><span>Email address</span><div className="auth-input"><Mail size={18} /><input name="email" type="email" placeholder="you@example.com" value={form.email} onChange={update} required /></div></label>
            {mode === "register" && <label><span>Phone number (optional)</span><div className="auth-input"><Phone size={18} /><input name="phone" type="tel" placeholder="Enter phone number" value={form.phone} onChange={update} /></div></label>}
            <label><span>Password</span><div className="auth-input"><LockKeyhole size={18} /><input name="password" type="password" placeholder={mode === "register" ? "At least 8 characters" : "Enter your password"} value={form.password} onChange={update} minLength={mode === "register" ? 8 : undefined} required /></div></label>
            {message && <div className="auth-message" role="status">{message}</div>}
            <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}<ArrowRight size={18} /></button>
          </form>
          <p className="auth-terms">By continuing, you agree to use SmartBus responsibly.</p>
        </div>
      </section>
    </main>
  );
}

export default Auth;
