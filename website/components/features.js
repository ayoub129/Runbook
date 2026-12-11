const groups = [
  {id:'capture',number:'01',title:'Capture the whole process.',label:'RECORD & CAPTURE',icon:'◉',items:[
    ['Start and stop recording','Each supported button or link click becomes a step named after what you clicked, with a screenshot that highlights it.'],
    ['Capture a step manually','Save the current browser viewport whenever a step needs extra context.'],
    ['Record across selected tabs','Add another tab to the current recording when your workflow spans multiple pages.'],
    ['See recording status','Check included tabs, recording notices, and missed-capture counts from the popup.']
  ]},
  {id:'organize',number:'02',title:'A workspace for every guide.',label:'SAVE & ORGANIZE',icon:'▤',items:[
    ['Create a new guide','Start a fresh draft while keeping earlier guides in your local library.'],
    ['Reopen saved guides','Switch between the current guide and previous guides from My guides.'],
    ['Preview captured steps','See saved step titles, screenshots, and the step count directly in the popup.'],
    ['Keep drafts on your device','Captures and edits are stored locally in your browser until you export them.']
  ]},
  {id:'refine',number:'03',title:'Make every step worth following.',label:'EDIT & PROTECT',icon:'✎',items:[
    ['Edit titles and instructions','Rewrite each step in your own words. Changes save to the local guide.'],
    ['Reorder or remove steps','Move a step up or down, or delete an unnecessary capture.'],
    ['Redact screenshots','Drag solid boxes over sensitive details before sharing your guide.'],
    ['Review masks before saving','Undo the last box or cancel the edit. Saving permanently replaces that screenshot in the guide.']
  ]},
  {id:'export',number:'04',title:'Hand over files you can keep.',label:'EXPORT & SHARE',icon:'↗',items:[
    ['Download a guide ZIP','Package the guide and screenshot image files together in one download.'],
    ['Choose your ZIP filename','Give the download a recognizable name, or keep the generated default.'],
    ['Get editable HTML','Export numbered steps, instructions, and screenshots as an HTML guide you can modify.'],
    ['Open offline or use in your wiki','Unzip and open the guide locally, or bring its text and images into your documentation tool.']
  ]}
];
export default function Features(){return <section id="features" className="features-section wrap" aria-labelledby="features-heading">
  <div className="section-heading"><div><p className="eyebrow">02 / INSIDE THE EXTENSION</p><h2 id="features-heading">The complete toolkit.<br/><span>From first click to final file.</span></h2></div><p>Explore what Runbook Pack already does, from the toolbar popup to My guides and the screenshot editor.</p></div>
  <nav className="feature-index" aria-label="Browse extension features">{groups.map(g=><a key={g.id} href={'#feature-'+g.id}><span>{g.number}</span>{g.label}<b aria-hidden="true">↓</b></a>)}</nav>
  <div className="feature-grid">{groups.map(g=><article className="feature-group" id={'feature-'+g.id} key={g.id}><div className="feature-group-top"><span className="feature-icon" aria-hidden="true">{g.icon}</span><p className="eyebrow">{g.label}</p><span className="feature-number">{g.number}</span></div><h3>{g.title}</h3><ul>{g.items.map(([title,description])=><li key={title}><span aria-hidden="true">✓</span><div><h4>{title}</h4><p>{description}</p></div></li>)}</ul></article>)}</div>
  <aside className="feature-note"><span aria-hidden="true">↳</span><p><strong>A quick note on capture.</strong> Screenshots include the visible browser viewport. Review them before sharing and use redaction to cover sensitive details. Automatic recording captures supported clicks; manual capture fills in the rest.</p><a className="text-link" href="/sample-guide">Explore the output ↗</a></aside>
</section>}
