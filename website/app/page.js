import Script from 'next/script';
import {homeContent} from './home-content';
import Features from '../components/features';
import {withCheckoutLink} from '../lib/checkout';
const marker='<section class="ownership wrap">';
const content=withCheckoutLink(homeContent,process.env.CREEM_CHECKOUT_URL);
const split=content.indexOf(marker);
export default function Home(){return <><main><div dangerouslySetInnerHTML={{__html:content.slice(0,split)}}/><Features/><div dangerouslySetInnerHTML={{__html:content.slice(split)}}/></main><Script src="/demo.js" strategy="afterInteractive"/></>;}
