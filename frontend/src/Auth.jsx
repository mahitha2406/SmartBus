import React, { useState } from 'react';
import {
  BusFront,
  Mail,
  LockKeyhole,
  UserRound,
  Phone,
  ArrowRight
} from 'lucide-react';

import './Auth.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function Auth({ onAuthSuccess }) {
  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: ''
  });

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setLoading(true);
    setMessage('');

    try {
      const response = await fetch(
        `${API}/auth/${mode === 'login' ? 'login' : 'register'}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(
            mode === 'login'
              ? {
                  email: form.email,
                  password: form.password
                }
              : {
                  name: form.name,
                  email: form.email,
                  phone: form.phone,
                  password: form.password
                }
          )
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Authentication failed');
      }

      if (mode === 'register') {
        setMessage('Account created successfully! Please log in.');

        setMode('login');

        setForm({
          name: '',
          email: form.email,
          phone: '',
          password: ''
        });

        return;
      }

      if (!data.token || !data.user) {
        throw new Error('Invalid login response from server.');
      }

      // App.jsx handles storing the session.
      onAuthSuccess(data);

    } catch (error) {
      setMessage(error.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">

      {/* LEFT BRAND SECTION */}

      <section className="auth-brand-panel">

        <div className="auth-brand">
          <span className="auth-brand-icon">
            <BusFront size={27} />
          </span>

          <span>
            Smart<span>Bus</span>
          </span>
        </div>

        <div className="auth-hero-copy">

          <div className="auth-kicker">
            SMART CAMPUS MOBILITY
          </div>

          <h1>
            Your Ride.<br />
            Your Route.<br />
            <em>Your Time.</em>
          </h1>

          <p>
            Forget the uncertainty of waiting.
            Track your college bus live, follow your route
            and stay connected throughout your journey.
          </p>

        </div>

        {/* ANIMATED CAMPUS SCENE */}

        <div className="campus-scene">

          <div className="campus-buildings">

            <div className="building building-one">
              <div className="building-windows">
                {Array.from({ length: 12 }).map((_, i) => (
                  <span key={i} />
                ))}
              </div>
            </div>

            <div className="building building-two">
              <div className="building-windows">
                {Array.from({ length: 12 }).map((_, i) => (
                  <span key={i} />
                ))}
              </div>
            </div>

            <div className="building building-three">
              <div className="building-windows">
                {Array.from({ length: 12 }).map((_, i) => (
                  <span key={i} />
                ))}
              </div>
            </div>

          </div>

          <div className="scene-tree" />
          <div className="scene-tree" />

          <div className="street-light light-one" />
          <div className="street-light light-two" />

          <div className="bus-road">
            <div className="road-line" />
          </div>

          <div className="moving-bus bus-one">
            <BusFront size={35} />
            <span>SB 101</span>
          </div>

          <div className="moving-bus bus-two">
            <BusFront size={35} />
            <span>SB 102</span>
          </div>

          <div className="moving-bus bus-three">
            <BusFront size={35} />
            <span>SB 103</span>
          </div>

        </div>

        <div className="auth-bottom-note">
          BUILT FOR SMARTER CAMPUS JOURNEYS
        </div>

      </section>

      {/* RIGHT LOGIN SECTION */}

      <section className="auth-form-panel">

        <div className="auth-form-wrap">

          <div className="auth-mobile-brand">
            <BusFront size={27} />
            Smart<span>Bus</span>
          </div>

          <div className="auth-kicker">
            WELCOME TO SMARTBUS
          </div>

          <h2>
            {mode === 'login'
              ? 'Welcome back.'
              : 'Create account.'}
          </h2>

          <p className="auth-subtitle">
            {mode === 'login'
              ? 'Sign in to continue your journey.'
              : 'Join SmartBus and make your commute smarter.'}
          </p>

          {/* LOGIN / REGISTER TABS */}

          <div className="auth-tabs">

            <button
              type="button"
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login');
                setMessage('');
              }}
            >
              Sign In
            </button>

            <button
              type="button"
              className={mode === 'register' ? 'active' : ''}
              onClick={() => {
                setMode('register');
                setMessage('');
              }}
            >
              Register
            </button>

          </div>

          {/* FORM */}

          <form className="auth-form" onSubmit={handleSubmit}>

            {mode === 'register' && (
              <>
                <label>
                  <span>Full Name</span>

                  <div className="auth-input">
                    <UserRound size={18} />

                    <input
                      type="text"
                      name="name"
                      placeholder="Enter your full name"
                      value={form.name}
                      onChange={handleChange}
                      required
                    />
                  </div>
                </label>

                <label>
                  <span>Phone Number</span>

                  <div className="auth-input">
                    <Phone size={18} />

                    <input
                      type="tel"
                      name="phone"
                      placeholder="Enter your phone number"
                      value={form.phone}
                      onChange={handleChange}
                      required
                    />
                  </div>
                </label>
              </>
            )}

            <label>
              <span>Email Address</span>

              <div className="auth-input">
                <Mail size={18} />

                <input
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </label>

            <label>
              <span>Password</span>

              <div className="auth-input">
                <LockKeyhole size={18} />

                <input
                  type="password"
                  name="password"
                  placeholder="Enter your password"
                  value={form.password}
                  onChange={handleChange}
                  required
                  minLength={6}
                />
              </div>
            </label>

            {message && (
              <div className="auth-message">
                {message}
              </div>
            )}

            <button
              type="submit"
              className="auth-submit"
              disabled={loading}
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}

              {!loading && <ArrowRight size={18} />}
            </button>

          </form>

          <div className="auth-terms">
            Your Ride. Your Route. Your Time.
            <br />
            SmartBus Campus Transportation System
          </div>

        </div>

      </section>

    </main>
  );
}