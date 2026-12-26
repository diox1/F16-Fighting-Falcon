// Optional owner tags. Defer all setup to this script, never game startup.
import('./analytics.js').then(({connectAnalytics})=>connectAnalytics(async blocked=>{
  function customTags(header,footer){
    const frame=document.createElement('iframe');
    frame.hidden=true;frame.tabIndex=-1;frame.title='Site analytics';frame.referrerPolicy='no-referrer';
    frame.setAttribute('sandbox','allow-scripts');
    const policy="default-src 'none'; base-uri 'none'; script-src https: 'unsafe-inline'; connect-src https:; img-src https: data:; form-action 'none'";
    frame.srcdoc='<!doctype html><html><head><meta name="referrer" content="no-referrer">'+
      '<meta http-equiv="Content-Security-Policy" content="'+policy+'">'+header+'</head><body>'+footer+'</body></html>';
    document.body.append(frame);
  }

  function loadGoogle(id){
    return new Promise(resolve=>{
      const script=document.createElement('script');
      const finish=loaded=>{
        clearTimeout(timer);
        script.onload=script.onerror=null;
        resolve(loaded);
      };
      const timer=setTimeout(()=>finish(false),6000);
      script.onload=()=>finish(true);
      script.onerror=()=>finish(false);
      script.src='https://www.googletagmanager.com/gtag/js?id='+id;
      script.referrerPolicy='no-referrer';script.async=true;
      document.head.append(script);
    });
  }

  const res=await fetch('/multiplayer/site-tags',{credentials:'omit',cache:'no-store',
    referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(4000)});
  if(!res.ok)return;
  const {measurementId:id,header='',footer=''}=await res.json();
  if(blocked())return;
  if(header||footer)customTags(header,footer);
  if(typeof id!=='string'||!/^G-[A-Z0-9]{6,16}$/.test(id)||blocked(id))return;

  window.dataLayer??=[];
  window.gtag??=function(){window.dataLayer.push(arguments)};
  window.gtag('js',new Date());
  if(!await loadGoogle(id)||blocked(id))return;
  // Attribute the game to its own origin. Drop paths, invite fragments,
  // query strings, dynamic titles and referrers.
  window.gtag('config',id,{page_location:location.origin+'/',page_title:'F-16 Fighting Falcon',
    page_referrer:'',ignore_referrer:true,send_page_view:false,
    allow_google_signals:false,allow_ad_personalization_signals:false});
  window.gtag('event','page_view',{send_to:id});
  return id;
})).catch(()=>{});
