import ContactForm from '../../components/contact-form';
export const metadata={title:'Contact | Runbook Pack',description:'Get help, share feedback, or ask about Runbook Pack.'};
export default async function Contact({searchParams}){
 const params=await searchParams;
 const initialFeedback=params.result==='sent'
  ?{status:'success',message:'Your message has been received. Thanks for reaching out!'}
  :params.result==='error'?{status:'error',message:typeof params.reason==='string'?params.reason.slice(0,250):'Your message could not be sent. Please try again.'}:undefined;
 return <main className="wrap contact-page"><div className="contact-intro"><p className="eyebrow">LET'S TALK</p><h1>A question?<br/><em>You're in the right place.</em></h1><p className="lead">Ask about Runbook Pack, share an idea, or tell us where you got stuck.</p><p className="contact-email">Prefer email? <a href="mailto:ayoub@berouijil.com">ayoub@berouijil.com ↗</a></p></div><ContactForm initialFeedback={initialFeedback}/></main>
}
