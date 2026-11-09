'use client';
import {useEffect, useRef, useState} from 'react';
import {validateContact} from '../lib/contact';

export default function ContactForm({initialFeedback}) {
  const [state, setState] = useState(initialFeedback || {status: 'idle', message: ''});
  const feedback = useRef(null);
  useEffect(() => {
    if (state.status === 'error' || state.status === 'success') feedback.current?.focus();
  }, [state]);

  async function submit(event) {
    event.preventDefault();
    if (state.status === 'sending') return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const validation = validateContact(data);
    if (validation.error) {
      setState({status: 'error', message: validation.error});
      return;
    }
    setState({status: 'sending', message: 'Sending your message…'});
    try {
      const response = await fetch('/api/contact', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(data), signal: AbortSignal.timeout(15000)
      });
      let result;
      try { result = await response.json(); }
      catch { throw new Error('The contact service returned an unexpected response. Please reload this page and try again.'); }
      if (!response.ok) throw new Error(result.error || 'Your message could not be saved. Please try again.');
      form.reset();
      setState({status: 'success', message: 'Your message has been received. Thanks for reaching out!'});
    } catch (error) {
      const message = error.name === 'TimeoutError' || error.name === 'AbortError'
        ? 'The request timed out. Delivery could not be confirmed. Please try again later or email us directly.'
        : error instanceof TypeError ? 'Could not reach the contact service. Check your connection and try again.'
        : error.message || 'Your message could not be sent. Please try again.';
      setState({status: 'error', message});
    }
  }

  return <form className="contact-form" action="/api/contact" method="post" onSubmit={submit} noValidate aria-busy={state.status === 'sending'}>
    <h2>Send a message</h2>
    <p>A little context helps us help you. All fields are required.</p>
    <p ref={feedback} tabIndex={-1} className={'form-status ' + state.status}
      role={state.status === 'error' ? 'alert' : 'status'} aria-live="polite">{state.message}</p>
    <fieldset disabled={state.status === 'sending'}>
      <label htmlFor="contact-name">Your name</label>
      <input id="contact-name" name="name" autoComplete="name" required minLength={2} maxLength={100} placeholder="Taylor Reed"/>
      <label htmlFor="contact-email">Email address</label>
      <input id="contact-email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@company.com"/>
      <label htmlFor="contact-subject">What is it about?</label>
      <select id="contact-subject" name="subject" defaultValue="general">
        <option value="general">General question</option><option value="support">Product support</option>
        <option value="feedback">Feedback or idea</option><option value="pricing">Pricing</option>
      </select>
      <label htmlFor="contact-message">Your message</label>
      <textarea id="contact-message" name="message" required minLength={10} maxLength={5000} rows={6}
        aria-describedby="message-requirements" placeholder="Tell us what's on your mind…"/>
      <small id="message-requirements">Please enter between 10 and 5,000 characters.</small>
      <div className="form-trap" aria-hidden="true"><label htmlFor="contact-website">Leave this empty</label>
        <input id="contact-website" name="website" tabIndex={-1} autoComplete="off"/></div>
      <button className="button primary" type="submit">{state.status === 'sending' ? 'Sending…' : 'Send message ↗'}</button>
    </fieldset>
    <small>We'll store your name, email, and message to respond to your request.</small>
  </form>;
}
