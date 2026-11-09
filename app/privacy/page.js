export const metadata = {
  title: 'Privacy | Runbook Pack',
  description: 'How the Runbook Pack Chrome extension handles screenshots, draft guides, and exports.',
  alternates: { canonical: 'https://runbook-pack.vercel.app/privacy' }
};

export default function Privacy() {
  return (
    <main className="wrap privacy-page">
      <p className="eyebrow">RUNBOOK PACK</p>
      <h1>Privacy policy</h1>
      <p className="lead">How the Chrome extension and this website handle your information.</p>

      <section>
        <h2>What the extension captures</h2>
        <p>When you capture a step or start recording, Runbook Pack uses the visible browser tab to make a draft guide. During recording, it detects supported clicks in tabs you add. It uses the page address to check capture scope and uses page titles and screenshots to create steps. Screenshots can include anything visible, including names, email addresses, and text you entered on the page.</p>
      </section>
      <section>
        <h2>Where guides are stored</h2>
        <p>Draft guides, instructions you enter, and screenshots are saved in local storage within your Chrome profile using IndexedDB. Recording state is stored in Chrome extension session storage. The extension processes screenshots and redactions on your device. It does not upload guides, screenshots, page addresses, or click activity to Runbook Pack or a third party, and it does not send extension usage analytics.</p>
      </section>
      <section>
        <h2>Exporting and deleting data</h2>
        <p>You choose when to download a ZIP containing editable HTML and the saved screenshots. Review and redact sensitive details before sharing it. Saving a redaction replaces the image used for future exports. Earlier ZIPs are separate files. Drafts stay in Chrome until you remove steps or clear the extension’s data, such as by uninstalling it. Manage exported copies separately.</p>
      </section>
      <section>
        <h2>Contacting us</h2>
        <p>If you use the website contact form, we store the name, email address, subject, message, and submission time in MongoDB so we can respond. If you email us, we receive the information you include. For privacy questions or to request deletion of a contact message, email <a href="mailto:ayoub@berouijil.com">ayoub@berouijil.com</a>.</p>
      </section>
    </main>
  );
}
