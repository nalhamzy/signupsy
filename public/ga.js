// Signupsy: the studio's Google Analytics 4 setup (ops/growth/web-analytics/ga-snippet.html in the studio repo),
// kept in a file because the site's content security policy runs no inline script. No ads storage anywhere; in the
// EEA, UK and Switzerland GA cookies stay off (cookieless pings only).
// Privacy: nothing people type ever goes to Google. A sign-up line arrives as /new?q=..., so the page address and
// the previous page are sent with only campaign keys (utm_*, gclid) and the template slug (t) kept, and never a
// #fragment. No custom events are sent: sheet titles, names, notes, phones and emails stay out of Google Analytics.
window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
(function(){var n={ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"},
eu=["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE","IS","LI","NO","GB","CH"];
gtag("consent","default",Object.assign({analytics_storage:"denied",region:eu},n));
gtag("consent","default",Object.assign({analytics_storage:"granted"},n));})();
(function(){
  var keep=/^(utm_[a-z_]+|gclid|t)$/;
  function clean(u){
    if(!u)return "";
    try{
      var x=new URL(u);
      if(x.origin!==location.origin)return x.origin+"/";
      var p=new URLSearchParams();
      x.searchParams.forEach(function(v,k){if(keep.test(k))p.append(k,v);});
      var s=p.toString();
      return x.origin+x.pathname+(s?"?"+s:"");
    }catch(e){return "";}
  }
  window.__gaPage={page_location:clean(location.href),page_referrer:clean(document.referrer)};
  gtag("set",window.__gaPage);
})();
gtag("js",new Date());
gtag("config","G-LGG5NC67BR",Object.assign({allow_google_signals:false,allow_ad_personalization_signals:false},window.__gaPage));
