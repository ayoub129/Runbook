import Script from 'next/script';
import {homeContent} from './home-content';
import Features from '../components/features';
const marker='<section class="ownership wrap">';
const split=homeContent.indexOf(marker);
export default function Home(){return <><main><div dangerouslySetInnerHTML={{__html:homeContent.slice(0,split)}}/><Features/><div dangerouslySetInnerHTML={{__html:homeContent.slice(split)}}/></main><Script src="/demo.js" strategy="afterInteractive"/></>;}
