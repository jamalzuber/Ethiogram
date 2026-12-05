// v78 loader fix: dynamic SDK import below (static esm.sh import hung the whole module on Galaxy WebView)
let __sdkCreateClient = null;

const cfg = window.ETHIOGRAM_CONFIG || {};
let live = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
const recoveryQuery = new URLSearchParams(location.search);
const recoveryHash = new URLSearchParams(location.hash.slice(1));
const recoveryRoute = recoveryQuery.get('reset-password') === '1' || recoveryHash.get('type') === 'recovery';
const recoveryCallbackPresent = recoveryHash.get('type') === 'recovery' || (recoveryQuery.get('reset-password') === '1' && recoveryQuery.has('code'));
const recoveryMarker = 'ethiogram-password-recovery-v1';
function hasRecoveryMarker(){ try { return sessionStorage.getItem(recoveryMarker) === '1'; } catch { return false; } }
function setRecoveryMarker(enabled){ try { if(enabled) sessionStorage.setItem(recoveryMarker,'1'); else sessionStorage.removeItem(recoveryMarker); } catch {} }
// v77: sign-in hardening + calling accept-loss fix (caller polls direct_calls accepted; double-tap guard; loader URL fix)
const rememberSignInKey='ethiogram-remember-signin-v1';
// v53: "remember" now means remember my EMAIL only, never auto-login.
const savedEmailKey='ethiogram-saved-email-v1';
const authStorageKey=(()=>{try{return `sb-${new URL(cfg.SUPABASE_URL).hostname.split('.')[0]}-auth-token`;}catch{return 'ethiogram-auth-token';}})();
function rememberSignIn(){try{return localStorage.getItem(rememberSignInKey)==='true';}catch{return false;}}
function getSavedEmail(){try{return localStorage.getItem(savedEmailKey)||'';}catch{return '';}}
function setSavedEmail(email){try{if(rememberSignIn()){if(email)localStorage.setItem(savedEmailKey,email);}else{localStorage.removeItem(savedEmailKey);}}catch{}}
// v64 Remember-me: device-local ONLY. Saved only on successful sign-in when
// "Remember me" is checked; never logged, never in URL/analytics. Panel still
// opens first on cold start (v53) — saved creds only prefill, never auto-login.
const savedPasswordKey='ethiogram-saved-password-v1';
function getSavedPassword(){try{return rememberSignIn()?(localStorage.getItem(savedPasswordKey)||''):'';}catch{return '';}}
function saveRememberedCredentials(email,password){try{if(email)localStorage.setItem(savedEmailKey,email);if(password)localStorage.setItem(savedPasswordKey,password);}catch{}}
function clearSavedCredentials(){try{localStorage.removeItem(savedEmailKey);localStorage.removeItem(savedPasswordKey);}catch{}}
function clearSavedPassword(){try{localStorage.removeItem(savedPasswordKey);}catch{}}
function authSubmitGuard(){const n=Date.now();if(window.__authSubmitAt&&n-window.__authSubmitAt<800)return false;window.__authSubmitAt=n;return true;}
function prefillRememberedCredentials(){try{const em=document.getElementById('auth-email'),pw=document.getElementById('auth-password'),rm=document.getElementById('remember-signin');if(rm)rm.checked=rememberSignIn();if(em&&!em.value){const se=getSavedEmail();if(se)em.value=se;}if(pw&&!pw.value&&rememberSignIn()){const sp=getSavedPassword();if(sp)pw.value=sp;}}catch(e){}}
// v53 COLD START: every fully-closed/reopened launch starts at the sign-in panel,
// even if a session was saved. Clear any persisted Supabase session token on every
// fresh page load (WebView process start), but KEEP the saved email for prefill.
// Password-reset recovery links are exempt: they carry a short-lived session.
const isRecoveryBoot = recoveryRoute || recoveryCallbackPresent;
if(live&&!isRecoveryBoot){try{localStorage.removeItem(authStorageKey);sessionStorage.removeItem(authStorageKey);}catch{}}
// v53: session lives in sessionStorage ONLY, so an in-session sign-in survives
// navigation but is gone on the next cold start.
const authStorage={
 getItem(key){try{return sessionStorage.getItem(key);}catch{return null;}},
 setItem(key,value){try{sessionStorage.setItem(key,value);try{localStorage.removeItem(key);}catch{}}catch(error){console.warn('Could not save sign-in session:',error);}},
 removeItem(key){try{localStorage.removeItem(key);sessionStorage.removeItem(key);}catch{}}
};
function withTimeout(promise,ms,label){return Promise.race([promise,new Promise((_,rej)=>setTimeout(()=>rej(new Error((label||'Request')+' timed out after '+(ms/1000)+'s')),ms))]);}
let supabase = null;
// v78 loader fix: the SDK loads in the background while the shell paints; a
// hung CDN can never block boot. init() awaits this before session restore.
const __sdkReady = (async () => {
  if (!live) return;
  try {
    const sdk = await withTimeout(import('https://esm.sh/@supabase/supabase-js@2'), 9000, 'Auth SDK load');
    __sdkCreateClient = (sdk && (sdk.createClient || sdk.default)) || null;
    if (__sdkCreateClient) supabase = __sdkCreateClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { storage:authStorage, storageKey:authStorageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  } catch (e) {
    console.warn('Ethiogram auth SDK unavailable, running offline/demo mode:', e && e.message ? e.message : e);
    live = false; supabase = null;
  }
})();
const $ = (s, root=document) => root.querySelector(s);

// v31: centered loading overlay (shown during init + route changes; never blocks input),
// debounce helper for search inputs, and a feed skeleton flag. Additive only.
let appLoaderShownAt = 0, feedRenderedOnce = false;
function showAppLoader(){ const l = $('#app-loader'); if (!l) return; l.hidden = false; l.classList.remove('app-loader-hide'); appLoaderShownAt = Date.now(); }
function hideAppLoader(){ const l = $('#app-loader'); if (!l || l.hidden) return; l.dataset.appLoaded = '1'; const wait = Math.max(0, 350 - (Date.now() - appLoaderShownAt)); setTimeout(() => { l.classList.add('app-loader-hide'); setTimeout(() => { l.hidden = true; }, 480); }, wait); }
function showLoaderError(msg){ const l=$('#app-loader'); if(!l)return; l.hidden=false; l.classList.remove('app-loader-hide'); l.dataset.appLoaded='1'; let box=$('#app-loader-error'); if(!box){ box=document.createElement('div'); box.id='app-loader-error'; box.className='app-loader-error'; box.innerHTML='<p></p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px"><button type="button" id="app-loader-retry">Try again</button><button type="button" id="app-loader-reset">Clear cache & retry</button></div>'; l.appendChild(box); box.querySelector('#app-loader-retry').addEventListener('click',()=>location.replace(location.pathname+'?v=ethiogram-v78&retry='+Date.now()+'&nosw=1'+location.hash)); box.querySelector('#app-loader-reset').addEventListener('click',async()=>{ try{ if('serviceWorker' in navigator){ const rs=await navigator.serviceWorker.getRegistrations().catch(()=>[]); await Promise.all(rs.map(r=>r.unregister().catch(()=>{}))); } if('caches' in window){ const ks=await caches.keys().catch(()=>[]); await Promise.all(ks.map(k=>caches.delete(k).catch(()=>{}))); } }catch(e){} location.replace(location.pathname+'?v=ethiogram-v78&retry='+Date.now()+'&nosw=1'+location.hash); }); } box.querySelector('p').textContent=msg||'Ethiogram is taking too long to load. Check your connection, then try again.'; }
async function resetStuckShell(){ try{ if('serviceWorker' in navigator){ const rs=await navigator.serviceWorker.getRegistrations().catch(()=>[]); await Promise.all(rs.map(r=>r.unregister().catch(()=>false))); } if('caches' in window){ const ks=await caches.keys().catch(()=>[]); await Promise.all(ks.filter(k=>k.indexOf('ethiogram')===0).map(k=>caches.delete(k).catch(()=>false))); } }catch(e){} }
setTimeout(() => { hideAppLoader(); }, 8000);
function debounce(fn, ms){ let t; return function(){ const a = arguments, c = this; clearTimeout(t); t = setTimeout(() => fn.apply(c, a), ms); }; }
const SKELETON_HTML = '<div class="skeleton-card card" aria-hidden="true"><div class="skel-head"><div class="skel skel-avatar"></div><div class="skel-lines"><div class="skel skel-line"></div><div class="skel skel-line short"></div></div></div><div class="skel skel-media"></div></div><div class="skeleton-card card" aria-hidden="true"><div class="skel-head"><div class="skel skel-avatar"></div><div class="skel-lines"><div class="skel skel-line"></div><div class="skel skel-line short"></div></div></div><div class="skel skel-media"></div></div>';
const I18N_AM = {
 "Community, in your own words": "ማህበረሰብ፣ በራስዎ ቃል",
 "Search people on Ethiogram": "ሰዎችን በኢትዮግራም ፈልግ",
 "Checking connection…": "ግንኙነት በመፈተሽ ላይ…",
 "Private audio call": "የግል የድምጽ ጥሪ",
 "Call status": "የጥሪ ሁኔታ",
 "Mute": "ድምጁን ዝጋ",
 "End call": "ጥሪውን አቁጥ",
 "Home feed": "ዋና መገናኛ",
 "Discover": "አግኝ",
 "My profile": "ፕሮፋይሌ",
 "Notifications": "ማሳወቂያዎች",
 "Messages": "መልእክቶች",
 "Safety & reports": "ደህንነት እና ሪፖርቶች",
 "Moderation": "ሞዴሬሽን",
 "Owner Hub": "የባለቤት ማእከል",
 "Not signed in": "አልገባም",
 "Sign in / Create account": "ግባ / መለያ ፍጠር",
 "Sign out": "ውጣ",
 "Home": "ቤት",
 "Everyone": "ሁሉም",
 "Following": "የሚከተሉት",
 "Post": "ለጥፍ",
 "Remove selected media": "የተመረጠውን ሚዲያ አስወግድ",
 "Posts and uploaded media are public.": "ለጥፎች እና የተሰቀሉ ሚዲያዎች የህዝብ ናቸው።",
 "What’s on your mind?": "ምን አስተሳሰብ አለዎት?",
 "Who’s on your mind?": "ምን አስተሳሰብ አለዎት?",
 "PEOPLE & IDEAS": "ሰዎች እና ሃሳቦች",
 "Find people in the community and choose who to follow.": "በማህበረሰቡ ሰዎችን ፈልግ እና ማን እንደሚከተሉ ይምረጡ።",
 "Your community profile will appear here.": "የማህበረሰብ ፕሮፋይልዎ እዚህ ይታያል።",
 "Be the first to share a thought with the community.": "በማህበረሰቡ ሃሳብ የሚጋሩ የመጀመሪያ ሰው ይሁኑ።",
 "Your feed is ready to grow": "መገናኛዎ ለማደግ ዝግጁ ነው",
 "Follow people in Discover and their public posts will show here.": "በDiscover ሰዎችን ይከተሉ እና የህዝብ ለጥፎቻቸው እዚህ ይታያሉ።",
 "It's quiet here—for now": "እዚህ ዝምታ ነው—ለአሁን",
 "＋ Follow": "ተከተል",
 "Follow": "ተከተል",
 "Hide post": "ለጥፉን ደብቅ",
 "Pin to top": "ወደ ላይ አጣብቅ",
 "Restore post": "ለጥፉን መልሰው",
 "Your post is live.": "ለጥፍዎ ቀጥታ ላይ ነው።",
 "Post hidden.": "ለጥፉ ተደብቋል።",
 "Post restored.": "ለጥፉ ተመልሷል።",
 "Post pinned.": "ለጥፉ ተጣብቋል።",
 "Post unpinned.": "ለጥፉ ተፈታቷል።",
 "Report this post": "ይህን ለጥፍ ክእይ",
 "Report this account": "ይህን መለያ ክእይ",
 "Report this comment": "ይህን አስተያየት ክእይ",
 "Report this content": "ይህን ይዘት ክእይ",
 "Add photo or video": "ፎቶ ወይም ቪዲዮ ጨምር",
 "Change photo or video": "ፎቶ ወይም ቪዲዮ ቀይር",
 "Sign in or create an account to do that.": "እንደዚያ કરવા ለመግባት ወይም መለያ ለመፍጠር ይግቡ።",
 "Sign-in could not reach the service:": "ግባቱ አገልግሎቱን መድረስ አልቻለም፦",
 "Signing in…": "በመግባት ላይ…",
 "Creating account…": "መለያ በመፍጠር ላይ…",
 "Create account": "መለያ ፍጠር",
 "Create your account": "መለያዎን ይፍጠሩ",
 "Create an account instead": "በምትኩ መለያ ይፍጠሩ",
 "I already have an account": "መለያ አለኝ",
 "Check your email to confirm your account, then sign in.": "መለያዎን ለማረጋገጥ ኢሜይልዎን ይመልከቱ፣ ከዚያ ይግቡ።",
 "If an account matches that email, a password-reset link has been sent.": "እርስዎ ኢሜይል ጋር የሚዛመጥ መለያ ካለ፣ የይለፍ ቃል ዳግም ማስቀመጫ አገናኝ ተልኳል።",
 "Sign in": "ግባ",
 "Forgot password?": "የይለፍ ቃል ረሳህ?",
 "Remember me on this device": "በዚህ መሣሪያ ገጽ አስታውሰኝ",
 "Welcome back": "እንደገና ወደቀዎት",
 "JOIN ETHIOGRAM": "ኢትዮግራምን ተቀላቀል",
 "Sign in to continue.": "ለመቀጠል ይግቡ።",
 "Email": "ኢሜይል",
 "Password": "የይለፍ ቃል",
 "New password": "አዲስ የይለፍ ቃል",
 "Confirm new password": "አዲስ የይለፍ ቃሉን አረጋግጥ",
 "Choose a new password": "አዲስ የይለፍ ቃል ይምረጡ",
 "Enter a new password for your Ethiogram account.": "ለኢትዮግራም መለያዎ አዲስ የይለፍ ቃል ያስገቡ።",
 "Save new password": "አዲሱን የይለፍ ቃል አስቀምጥ",
 "Saving password…": "የይለፍ ቃል በመቀመጥ ላይ…",
 "Save profile": "ፕሮፋይሉን አስቀምጥ",
 "Profile saved.": "ፕሮፋይሉ ተቀምጧል።",
 "Profile photo": "የፕሮፋይል ፎቶ",
 "Change profile photo": "የፕሮፋይል ፎቶ ቀይር",
 "Saved.": "ተቀምጧል።",
 "Signed in": "ገብተሃል",
 "‹ Back to My profile": "‹ ወደ ፕሮፋይሌ ተመለስ",
 "YOUR CORNER": "የእርስዎ ማዕዘን",
 "Edit my profile": "ፕሮፋይሌን አርምጃ",
 "Your profile is public to visitors of Ethiogram.": "ፕሮፋይልዎ ለኢትዮግራም ጎብኚዎች የህዝብ ነው።",
 "Remove photo": "ፎቶውን አስወግድ",
 "Choose profile photo": "የፕሮፋይል ፎቶ ይምረጡ",
 "Optional · JPG, PNG, WebP or GIF, up to 20 MB. Your photo is public.": "አማራጭ · JPG፣ PNG፣ WebP ወይም GIF፣ እስከ 20 MB። ፎቶዎ የህዝብ ነው።",
 "Display name": "የሚታይ ስም",
 "Username": "የተጠቃሚ ስም",
 "3–24 letters, numbers, or underscores.": "3–24 ፊደሎች፣ ቁጥሮች ወይም የታች መስመሮች።",
 "Short bio": "አጭር መግለጫ",
 "Keep it general; don’t post private contact or medical details.": "አጠቃላይ አድርገው፤ የግል ዕውቂያ ወይም የህክምና ዝርዝር አትለጥፍም።",
 "A little about you (optional)": "ስለ እርስዎ አጭር (አማራጭ)",
 "Your name": "ስምዎ",
 "Your posts": "ለጥፎችዎ",
 "No bio yet.": "እስካሁን መግለጫ የለም።",
 "Community member": "የማህበረሰብ አባል",
 "Choose a community member to view their profile.": "ፕሮፋይላቸውን ለመመልከት የማህበረሰብ አባል ይምረጡ።",
 "YOUR ACTIVITY": "የእርስዎ እንቅስቃሴ",
 "Likes, comments, new followers and messages.": "ወደህታዎች፣ አስተያየቶች፣ አዳዲስ ተከታዮች እና መልእክቶች።",
 "Refresh": "አድስ",
 "Push notifications": "የፑሽ ማሳወቂያዎች",
 "Get owner broadcasts on this device. You can turn this off anytime.": "የባለቤት ብሮድካስቶችን በዚህ መሣሪያ ገጽ ያግኙ። በማንኛውም ጊዜ ማጥፋት ይችላሉ።",
 "Enable push": "ፑሽን አግኝ",
 "Disable push": "ፑሽን አጥፋ",
 "Send test": "ሙከራ ላክ",
 "Push enabled on this device": "ፑሽን በዚህ መሣሪያ ገጽ ተነቅቷል",
 "Push disabled on this device": "ፑሽን በዚህ መሣሪያ ገጽ ተጠፍቷል",
 "Push display works on this device": "የፑሽ ማሳያ በዚህ መሣሪያ ገጽ ይሰራል",
 "Push permission was not granted": "የፑሽ ፍቃድ አልተሰጠም",
 "Your updates will appear here": "ዝመናዎችዎ እዚህ ይታያሉ",
 "Sign in to see activity on your account.": "በመለያዎ ላይ እንቅስቃሴን ለማየት ይግቡ።",
 "POST ACTIVITY": "የለጥፍ እንቅስቃሴ",
 "Likes": "ወደህታዎች",
 "liked your post": "ለጥፍዎን ወደውታል",
 "commented on your post": "በለጥፍዎ አስተያየት ሰጥቷል",
 "started following you": "እርስዎን መከተል ጀምሯል",
 "sent you a message": "መልእክት ላክልዎታል",
 "sent you an update": "ዝመና ላክልዎታል",
 "missed your audio call": "የድምጽ ጥሪዎን አልተነሳም",
 "just now": "አሁን",
 "Could not mark this notification as read.": "ይህን ማሳወቂያ እንደተነባበ አልተያዘም።",
 "PRIVATE AUDIO": "የግል ድምጽ",
 "Calls": "ጥሪዎች",
 "Audio calls with people who mutually follow you.": "እርስ በርስ የሚከተላለጡ ሰዎች ጋር የድምጽ ጥሪዎች።",
 "Create post": "ለጥፍ ፍጠር",
 "Calls are not recorded. Direct peer-to-peer connections may reveal your network address to the other participant and can fail on restrictive networks.": "ጥሪዎች አይቀረጡም። በቀጥታ ወደ ሰማት ግንኙነቶች የአውታረ መረብ አድራሻዎን ለሌላው ተሳታፊ ሊያሳዩ ይችላሉ እና በተወሰኑ አውታረ መረቦች ላይ ሊሳኩ ይችላሉ።",
 "Recent calls": "የቅርብ ጊዜ ጥሪዎች",
 "New call": "አዲስ ጥሪ",
 "Calls aren't recorded.": "ጥሪዎች አይቀረጡም።",
 "No calls yet": "ገና ጥሪ የለም",
 "No one to call yet": "ለመጥራት የሚችል ሰው የለም",
 "No calls yet": "እስካሁን ጥሪ የለም",
 "Your recent and missed calls will appear here.": "የቅርብ ጊዜ እና ያልተነሱ ጥሪዎችዎ እዚህ ይታያሉ።",
 "PRIVATE AUDIO CALL": "የግል የድምጽ ጥሪ",
 "Incoming call": "ገብቷል ጥሪ",
 "Incoming audio call": "ገብቷል የድምጽ ጥሪ",
 "Calls are not recorded. Direct calling may reveal your network address to the other participant.": "ጥሪዎች አይቀረጡም። ቀጥታዊ ጥሪ የአውታረ መረብ አድራሻዎን ለሌላው ተሳታፊ ሊያሳይ ይችላል።",
 "Accept": "ተቀበል",
 "Decline": "አትቀበልም",
 "Waiting for the other person to answer.": "ሌላው ሰው እንዲመልስ በመጠባበቅ ላይ።",
 "You can cancel before the other person answers.": "ሌላው ሰው ከመመለሱ በፊት መሰረዝ ይችላሉ።",
 "Call ended": "ጥሪው አልቋል",
 "Call declined.": "ጥሪው አልተቀበለም።",
 "Missed call": "ያልተነሳ ጥሪ",
 "Missed call.": "ያልተነሳ ጥሪ።",
 "The other person ended the call.": "ሌላው ሰው ጥሪውን አቋርጧል።",
 "Audio call": "የድምጽ ጥሪ",
 "Open an online private chat to start a call.": "ጥሪ ለመጀመር የመስመር ላይ የግል ውይይት ይክፈቱ።",
 "Audio isn’t recorded. Direct calls may reveal your network address to the other person.": "ድምጽ አይቀረጽም። ቀጥታዊ ጥሪዎች የአውታረ መረብ አድራሻዎን ለሌላው ሰው ሊያሳዩ ይችላሉ።",
 "MESSAGES": "መልእክቶች",
 "Privacy and safety": "ግላዊነት እና ደህንነት",
 "Only conversation participants have app access. Messages are not end-to-end encrypted, so don’t send passwords or sensitive information. Blocking either way stops messaging.": "የውይይት ተሳታፊዎች ብቻ መሣሪያ ገጹን መግባት ይችላሉ። መልእክቶች ሙሉ በሙሉ የተመሰጠሩ አይደሉም፣ ስለዚህ የይለፍ ቃሎችን ወይም ሚስጥራዊ መረጃዎችን አትላኩ። ማገድ በሁለቱም አቅጣጫዎች መልእክቶችን ያቆማል።",
 "Chats": "ውይይቶች",
 "Recent": "የቅርብ ጊዜ",
 "Search chats": "ውይይቶችን ፈልግ",
 "Your messages": "መልእክቶችዎ",
 "Your chats, all in one place": "ውይይቶችዎ፣ ሁሉም በአንድ ቦታ",
 "Select a conversation or message someone from Discover.": "ውይይት ይምረጡ ወይም ከDiscover ሰውን መልእክት ይላኩ።",
 "Write a private message": "የግል መልእክት ይጻፉ",
 "Send voice message": "የድምጽ መልእክት ላክ",
 "Discard": "አስወግድ",
 "Record voice message": "የድምጽ መልእክት ቀረጽ",
 "Record another voice message": "ሌላ የድምጽ መልእክት ቀረጽ",
 "Stop recording": "መቅረጽ አቁጥ",
 "Message…": "መልእክት…",
 "Send message": "መልእክት ላክ",
 "Connection lost. Try again.": "ግንኙነት ተቋርጧል። እንደገና ይሞክሩ።",
 "No answer": "ምላሽ የለም",
 "No answer.": "ምላሽ የለም።",
 "YOUR CONTROL": "የእርስዎ ቁጥጥር",
 "Block accounts you don’t want to interact with, or report a post or account for moderator review.": "መገናኘት የማይፈልጉ መለያዎችን ያግዱ ወይም ለሞዴሬተር ግምገማ ለጥፍ ወይም መለያ ይቀይጡ።",
 "Blocked accounts": "የታገደ መለያዎች",
 "Blocked accounts are hidden from your authenticated views and can’t follow or interact with you here.": "የታገደ መለያዎች ከእርስዎ እይታዎች ይደበቃሉ እና እዚህ መከተል ወይም መገናኘት አይችሉም።",
 "Your reports": "ሪፖርቶችዎ",
 "Reports are visible only to you and moderators. Reporting does not guarantee removal.": "ሪፖርቶች ለእርስዎ እና ለሞዴሬተሮች ብቻ ይታያሉ። ሪፖርት ማድረግ መወገድን አያረጋግጥም።",
 "Before going public": "ለህዝብ ከመሂድዎ በፊት",
 "Set a minimum age, publish community rules and a privacy notice, and decide how reports are handled. See the included MODERATION.md.": "ዝቅተኛ ዕድሜ ያስቀምጡ፣ የማህበረሰብ ህጎችን እና የግላዊነት ማሳወቂያ ያትምጡ፣ ሪፖርቶች እንዴት እንደሚታከሉ ይወስናሉ። MODERATION.md ይመልከቱ።",
 "COMMUNITY SAFETY": "የማህበረሰብ ደህንነት",
 "Tell moderators what needs review. Reports are private to you and moderators; submitting one does not automatically remove content.": "ሞዴሬተሮች ምን መፈተሽ እንዳለባቸው ይንገሩዋቸው። ሪፖርቶች ለእርስዎ እና ለሞዴሬተሮች የግል ናቸው፤ ማቅረብ ይዘትን በራስ-ሰር አያስወግድም።",
 "Reason": "ምክንያት",
 "Harassment or bullying": "ስደት ወይም ድብደባ",
 "Spam or scams": "ስፓም ወይም ማታለያ",
 "Unsafe or harmful content": "አደገዝ ወይም ጎጂ ይዘት",
 "Privacy concern": "የግላዊነት ስጋብ",
 "Something else": "ሌላ ነገር",
 "Details (optional)": "ዝርዝሮች (አማራጭ)",
 "Send report": "ሪፖርት ላክ",
 "Report sent for moderator review.": "ሪፖርቱ ለሞዴሬተር ግምገማ ተልኳል።",
 "Report resolved.": "ሪፖርቱ ተፈትቷል።",
 "Report dismissed.": "ሪፖርቱ ተሰናብቷል።",
 "TRUST & SAFETY": "እምነት እና ደህንነት",
 "Moderation queue": "የሞዴሬሽን ሰልፍ",
 "Review reports carefully. Hiding content is reversible in the database.": "ሪፖርቶችን በጥንቃቄ ይገምግሙ። ይዘትን መደበቅ በዳታባዙ ውስጥ ሊገለበጥ ይችላል።",
 "SITE MANAGEMENT": "የጣቢያ አስተዳደር",
 "A private overview of Ethiogram and its community-safety queue.": "የኢትዮግራም እና የማህበረሰብ ደህንነት ሰልፉ የግል አጠቃላይ እይታ።",
 "Your site overview will appear here.": "የጣቢያ አጠቃላይ እይታዎ እዚህ ይታያል።",
 "Overview": "አጠቃላይ እይታ",
 "Queue": "ሰልፍ",
 "Users": "ተጠቃሚዎች",
 "Content": "ይዘት",
 "More": "ተጨማሪ",
 "Open more navigation": "ተጨማሪ አሰስላ",
 "Feature Flags": "የባህሪ ማስወገጃዎች",
 "Staff Roles": "የሰራዊ ሚናዎች",
 "Mass Broadcasts": "የጅምላ ብሮድካስቶች",
 "Audit Logs": "የኦዲት መዝገባዎች",
 "API Keys": "API ቁልፎች",
 "Legal Policies": "ህጋዊ ፖሊሲዎች",
 "Open reports": "ሪፖርቶችን ክፈት",
 "Needs review": "ግምገማ ይፈልጋል",
 "Mark this report as resolved?": "ይህን ሪፖርት እንደተፈታ አድርገው?",
 "Moderation update saved.": "የሞዴሬሽን ዝመና ተቀምጧል።",
 "Block account": "መለያ አግድ",
 "Unblock account": "መለያ አግድ ፍታ",
 "Account blocked.": "መለያው ታግዷል።",
 "Account unblocked.": "መለያው ተልቋል።",
 "Account suspended.": "መለያው ተዘግይቷል።",
 "Suspend this account?": "ይህን መለያ አቁጥ?",
 "Restore this account?": "ይህን መለያ መልሰው?",
 "Ban this user?": "ይህን ተጠቃሚ እግደው?",
 "Ban the author?": "ጸሐፊውን እግደው?",
 "Revoke all sessions?": "ሁሉንም ክፍለ ጊዜያት (sessions) ሰርዝ?",
 "Sessions revoked.": "ክፍለ ጊዜያት ተሰርዘዋል።",
 "Revoke this key?": "ይህን ቁልፍ ሰርዝ?",
 "Key revoked.": "ቁልፉ ተሰርዟል።",
 "Role updated.": "ሚናው ተዘምንቷል።",
 "Flag updated.": "ማስወገጃው ተዘምንቷል።",
 "Policy saved.": "ፖሊሲ ተቀምጧል።",
 "Verification updated.": "ማረጋገጫ ተዘምንቷል።",
 "Password reset.": "የይለፍ ቃል ተዘምንቷል።",
 "Reset this password?": "ይህን የይለፍ ቃል ዳግም አስቀምጥ?",
 "Sign-ups are paused": "ምዝገባዎች ተቋርጧል",
 "Maintenance mode is ON": "የጥገና ሁነታ በርቷል",
 "In-app broadcast sent; push fan-out pending.": "በአፕ ውስጥ ብሮድካስት ተልኳል፤ የፑሽ አቅርቦት በመጠባበቅ ላይ።",
 "Send this broadcast?": "ይህን ብሮድካስት ላክ?",
 "Create this API key?": "ይህን API ቁልፍ ፍጠር?",
 "The full key will be shown once.": "ሙሉ ቁልፉ አንድ ጊዜ ይታያል።",
 "Owner access is restricted.": "የባለቤት መግባት የተገደበ ነው።",
 "Moderator access is required.": "የሞዴሬተር መግባት ያስፈልጋል።",
 "ACCOUNT SECURITY": "የመለያ ደህንነት",
 "Cancel": "ሰርዝ",
 "Close": "ዝጋ",
 "Save": "አስቀምጥ",
 "Send": "ላክ",
 "Delete": "ሰርዝ",
 "Remove": "አስወግድ",
 "Edit": "አርምጃ",
 "Search": "ፈልግ",
 "Search people": "ሰዎችን ፈልግ",
 "Search names or handles": "ስሞችን ወይም መያዞችን ፈልግ",
 "Try another search.": "ሌላ ፍለጋ ይሞክሩ።",
 "Your feed is ready": "መገናኛዎ ዝግጁ ነው",
 "Media removed.": "ሚዲያ ተወግዷል።",
 "Your download": "ወርድዎ",
 "Expired": "አልቋል",
 "Settings": "ቅንብሮች",
 "Settings & privacy": "ቅንብሮች እና ግላዊነት",
 "Account": "መለያ",
 "Privacy": "ግላዊነት",
 "Appearance": "ገጽታ",
 "Language": "ቋንቋ",
 "Help & support": "እርዳታ እና ድጋፍ",
 "Legal": "ህጋዊ",
 "Groups": "ቡድኖች",
 "Saved": "የተቀመጡ",
 "Discover people and posts": "ሰዎችን እና ለጥፎችን አግኝ",
 "Mark all read": "ሁሉንም እንደተነበበ አድርግ",
 "Clear": "አጽዳ",
 "Refresh": "አዲስ አድርግ",
 "Profile": "ፕሮፋይል",
 "Posts": "ለጥፎች",
 "About": "ስለ",
 "Photos": "ፎቶዎች",
 "Friends": "ጓደኞች",
 "Highlights": "አበልጠዎች",
 "Followers": "ተከታዮች",
 "Following": "ሚከተሉ",
 "Edit profile": "ፕሮፋይሉን አርትዖት",
 "Edit About": "ስለዖርት አድርግ",
 "Work": "ስራ",
 "Education": "ትምህርት",
 "Location": "ቦታ",
 "Joined": "የተቀላቀለ",
 "Create a group": "ቡድን ፍጠር",
 "Group name": "የቡድን ስም",
 "Create group": "ቡድን ፍጠር",
 "Feeling / Activity": "ስሜት / እንቅስቃሴ",
 "Cancel": "ሰርዝ",
 "Delete": "ሰርዝ",
 "Welcome back": "እንደገና ወደቀዎት",
 "Call log": "የጥሪ መዝገባ",
 "Video": "ቪዲዮ",
 "Audio": "ድምጽ",
 "Decline": "አትቀበል",
 "Accept": "ተቀበል",
 "Send": "ላክ",

};
const I18N_ATTRS = ['placeholder','aria-label','title','alt'];
let appLang = 'en';
try { appLang = localStorage.getItem('ethiogram_lang') || 'en'; } catch { appLang = 'en'; }
const origTitle = document.title;
function i18nSwapText(node){
  const raw = node.nodeValue; if (!raw) return;
  const trimmed = raw.trim(); if (!trimmed) return;
  if (node._i18nAm === trimmed) return;
  const am = I18N_AM[trimmed]; if (am === undefined) return;
  if (node._i18nOrig === undefined) node._i18nOrig = raw;
  node._i18nAm = am;
  const idx = raw.indexOf(trimmed);
  node.nodeValue = raw.slice(0, idx) + am + raw.slice(idx + trimmed.length);
}
function i18nRestoreText(node){
  if (node._i18nOrig !== undefined) { node.nodeValue = node._i18nOrig; node._i18nOrig = undefined; node._i18nAm = undefined; }
}
function i18nSwapAttrs(el){
  for (const a of I18N_ATTRS){
    const v = el.getAttribute(a); if (!v) continue;
    if (el._i18nAttrs && el._i18nAttrs[a] === v) continue;
    const am = I18N_AM[v]; if (am === undefined) continue;
    (el._i18nAttrs = el._i18nAttrs || {})[a] = v;
    el.setAttribute(a, am);
  }
}
function i18nRestoreAttrs(el){
  if (!el._i18nAttrs) return;
  for (const a of I18N_ATTRS){ const o = el._i18nAttrs[a]; if (o !== undefined) { el.setAttribute(a, o); delete el._i18nAttrs[a]; } }
}
function i18nWalk(toAm){
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())){
    const p = node.parentElement;
    if (!p) continue;
    const tag = p.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') continue;
    if (toAm) i18nSwapText(node); else i18nRestoreText(node);
  }
  document.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach(el => { if (toAm) i18nSwapAttrs(el); else i18nRestoreAttrs(el); });
}
let i18nApplying = false;
let i18nObserver = null;
function applyLang(){
  // v29 freeze fix: never let applyLang's own DOM writes retrigger the observer,
  // and only write when the value actually changed.
  if (i18nApplying) return;
  i18nApplying = true;
  if (i18nObserver) i18nObserver.disconnect();
  try {
    const newLang = appLang === 'am' ? 'am' : 'en';
    if (document.documentElement.lang !== newLang) document.documentElement.lang = newLang;
    const newTitle = appLang === 'am' ? (I18N_AM[origTitle] || origTitle) : origTitle;
    if (document.title !== newTitle) document.title = newTitle;
    i18nWalk(appLang === 'am');
    const status = $('#lang-status');
    const statusText = appLang === 'am' ? 'አማርኛ' : 'English';
    if (status && status.textContent !== statusText) status.textContent = statusText;
    const en = $('#lang-en'), am = $('#lang-am');
    if (en) { const v = appLang === 'am' ? 'false' : 'true'; if (en.getAttribute('aria-pressed') !== v) en.setAttribute('aria-pressed', v); }
    if (am) { const v = appLang === 'am' ? 'true' : 'false'; if (am.getAttribute('aria-pressed') !== v) am.setAttribute('aria-pressed', v); }
  } finally {
    i18nApplying = false;
    if (i18nObserver) i18nObserver.observe(document.body, { childList: true, subtree: true });
  }
}
function setAppLang(l){
  appLang = l === 'am' ? 'am' : 'en';
  try { localStorage.setItem('ethiogram_lang', appLang); } catch {}
  applyLang();
}
on('#lang-en', 'click', () => setAppLang('en'));
on('#lang-am', 'click', () => setAppLang('am'));
if (appLang === 'am') applyLang();
let i18nTimer = null;
// v29 freeze fix: observe childList only (not characterData), so typing in inputs
// and applyLang's own text writes never retrigger a full re-walk.
i18nObserver = new MutationObserver(() => {
  if (appLang !== 'am' || i18nApplying) return;
  clearTimeout(i18nTimer);
  i18nTimer = setTimeout(applyLang, 300);
});
i18nObserver.observe(document.body, { childList: true, subtree: true });

const $$ = (s, root=document) => [...root.querySelectorAll(s)];
function on(selector,event,handler){const el=$(selector);if(el)el.addEventListener(event,handler);else console.warn('Skipped missing Ethiogram control:',selector);return el;}
const MEDIA_BUCKET='ethiogram-media';
const VOICE_BUCKET='ethiogram-voice';
const VOICE_MAX=10*1024*1024, VOICE_MAX_SECONDS=180;
const VOICE_MIME_EXT={'audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'m4a'};
const IMAGE_MAX=20*1024*1024, VIDEO_MAX=50*1024*1024;
const MEDIA_EXT={ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm' };
const state = { user:null, profile:null, feedMode:'public', screen:'feed', profiles:new Map(), following:new Set(), blocked:new Set(), posts:[], demo:loadDemo(), reportPost:null, reportType:'post', authMode:'signin', authMethod:'email', authStep:'form', phoneResetArmed:false, phoneBusy:false, avatarPreviewUrl:null, postPreviewUrl:null, dmPeerId:null, dmQuery:'', dmRows:[], blockedBy:new Set(), recoverySessionReady:false, phoneOtp:{phone:null,purpose:null,expiresAt:0,resendAt:0,attempts:0,resendCount:0,codeSentAt:0}, otpTimer:null, photoZoom:1, photoPanX:0, photoPanY:0, photoReturnFocus:null, profileTargetId:null, profileReturnScreen:'discover', voiceRecorder:null, voiceStream:null, voiceChunks:[], voiceBlob:null, voicePreviewUrl:null, voiceTimer:null, voicePeerId:null, voiceUserId:null, voiceDiscarding:false, voiceObjectUrls:new Map(), notifications:[], notificationCount:null, unreadDmCount:null, missedCallCount:null, missedCallSeenAt:null, missedCallSeenLoaded:false, dmReadAt:new Map(), badgeTimer:null, badgeRefreshBusy:false, observedMediaViews:new Set(), viewObserver:null, dmChannel:null, dmChannelKey:null, dmStatusTimer:null, dmRefreshTimer:null, dmInboxRefreshTimer:null, dmPresenceOnline:false, dmTyping:false, peerReadAt:null, peerLastSeen:null, dmScrollByPeer:new Map(), dmRenderBusy:false, dmRenderQueued:false, dmRenderToken:0, dmLastTypingSent:0, dmTypingTimer:null, callState:"idle", callId:null, callPeerId:null, callRole:null, callPc:null, callLocalStream:null, callRemoteStream:null, callMuted:false, callCandidates:[], callChannels:new Map(), callChannelReady:new Set(), callRows:[], callInviteTimer:null, callDurationTimer:null, callDisconnectTimer:null, callRingTimer:null, callRingCtx:null, callRingMode:null, callRingOsc:null, callRingMaster:null, callWakeLock:null, callProxNative:false, callVideoTrack:null, callVideoOn:false, callVideoSender:null, callCamFacing:"user", callVideoSwapped:false,callZoomUser:1,callZoomEnv:1,callZoomCur:1,callZoomMin:1,callZoomMax:4,callZoomStep:0.5,callZoomCaps:null,__zoomBusy:false,pinchDist:0,callVideoRawTrack:null,callZoomCanvas:null,callZoomCanvasTrack:null,callZoomVidEl:null,callZoomRAF:0,callZoomEffective:1,callQualityAuto:true,callQualityTier:"720p",callQualityTimerAuto:null,callAudioEnhancer:null,callAudioCtx:null,callAudioEnhancedTrack:null,callAudioEnhanced:false, callRemoteVideoOn:false, callQualityTimer:null, callRenegBusy:false, callRenegTimer:null, __callSignalsPollTimer:null, __callResendTimer:null, __callSignalsSeen:null, __callSignalsSince:0, __callSignalsTableMissing:false, __callSignalProcessed:null, messagesReturnScreen:'feed', settingsReturnScreen:'feed', profileTab:'posts', feeling:'', discoverPosts:[], discoverQuery:'', savedVersion:0, groupId:null, groupsReturnScreen:'feed' };
let adminView='overview', adminDrawerOpen=false, adminSearch='', adminUserFilter='all', adminRange=7, adminProfiles=[], adminPosts=[], adminReports=[], adminCounts={members:null,posts:null,reports:null,newToday:null}, adminLoading=false, adminBound=false;
let adminSnap=null, adminAudit=[], adminBroadcasts=[], adminApiKeys=[], adminLegal=[], adminHashtags=[], adminFlags=[], adminAlerts=[];
let smsUsageRows=null, smsUsageError=null, adminGlobalQuery='', adminSheetContext=null, publicFlags={pause_signups:false,maintenance_mode:false}, activityTimer=null;

function loadDemo(){ try { return JSON.parse(localStorage.getItem('ethiogram-demo-v1')) || {profile:null,posts:[],comments:[],likes:[],commentReactions:[],follows:[],blocks:[],reports:[]}; } catch { return {profile:null,posts:[],comments:[],likes:[],commentReactions:[],follows:[],blocks:[],reports:[]}; } }
function saveDemo(){ localStorage.setItem('ethiogram-demo-v1', JSON.stringify(state.demo)); }
function uid(){ return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function escapeHtml(s=''){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function safeHandle(s=''){ return String(s).toLowerCase().replace(/[^a-z0-9_]/g,'').slice(0,24); }
function stamp(iso){ const d=new Date(iso); if(Number.isNaN(d.getTime())) return ''; return new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(d); }
function notice(msg, kind=''){ const n=$('#notice'); n.textContent=msg; n.className=`notice ${kind}`; n.hidden=false; clearTimeout(notice.timer); notice.timer=setTimeout(()=>n.hidden=true,6500); }
function initials(p){ return (p?.display_name||p?.username||'Ethiogram').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase(); }
function publicMediaUrl(path){ return live && path ? supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl : ''; }
function avatarMarkup(p,large=false){ const cls=large?'avatar lg':'avatar'; const id=large?' id="profile-avatar-preview"':''; if(p?.avatar_path&&live){const url=publicMediaUrl(p.avatar_path);return `<div${id} class="${cls} avatar-image"><img src="${escapeHtml(url)}" alt="${escapeHtml(p.display_name||'Profile photo')}" loading="lazy" decoding="async"></div>`;} return `<div${id} class="${cls}">${escapeHtml(initials(p))}</div>`; }

/* ===== v77 full: Profile About/Cover, Highlights, Saved, Groups, Discover (FB-standard light blue) ===== */
function aboutKey(uid){return 'ethiogram_about_'+uid;}
function loadAbout(uid){try{const a=JSON.parse(localStorage.getItem(aboutKey(uid))||'{}');return Object.assign({customUrl:'',mood:'',music:'',promptQ1:'',promptA1:'',promptQ2:'',promptA2:'',privacyFriends:'public',privacyPhotos:'public',featuredGroups:'',featuredPages:'',featuredVideos:'',introDataUrl:'',introKind:''},a);}catch(e){return {customUrl:'',mood:'',music:'',promptQ1:'',promptA1:'',promptQ2:'',promptA2:'',privacyFriends:'public',privacyPhotos:'public',featuredGroups:'',featuredPages:'',featuredVideos:'',introDataUrl:'',introKind:''};}}
function profileExtrasKey(uid){return 'ethiogram_profile_extras_'+uid;}
function loadProfileExtras(uid){try{return JSON.parse(localStorage.getItem(profileExtrasKey(uid))||'{}');}catch(e){return {};}}
function saveProfileExtras(uid,extras){try{localStorage.setItem(profileExtrasKey(uid),JSON.stringify(extras));}catch(e){}try{if(live&&supabase){supabase.from('profile_extras').upsert({user_id:uid,extras}).then(()=>{}).catch(()=>{});}}catch(e){}}
function albumsKey(uid){return 'ethiogram_albums_'+uid;}
function loadAlbums(uid){try{return JSON.parse(localStorage.getItem(albumsKey(uid))||'[]');}catch(e){return [];}}
function saveAlbums(uid,list){try{localStorage.setItem(albumsKey(uid),JSON.stringify(list));}catch(e){}}
function checkinsKey(uid){return 'ethiogram_checkins_'+uid;}
function loadCheckins(uid){try{return JSON.parse(localStorage.getItem(checkinsKey(uid))||'[]');}catch(e){return [];}}
function saveCheckins(uid,list){try{localStorage.setItem(checkinsKey(uid),JSON.stringify(list.slice(0,50)));}catch(e){}}
function profileCompleteness(profile,about,posts,followers,following){let s=0;if(profile?.display_name)s+=10;if(profile?.username)s+=10;if(profile?.bio)s+=10;if(profile?.avatar_path)s+=15;if(about?.coverPath)s+=10;if(about?.work||about?.education||about?.location)s+=10;if(about?.birthday)s+=5;if(about?.mood||about?.music)s+=5;if(about?.promptA1||about?.promptA2)s+=5;if(about?.customUrl)s+=5;if(about?.introDataUrl)s+=5;if(posts?.length)s+=5;if(followers?.length)s+=5;return Math.min(100,s);}
function activityLogFor(id,posts){const items=[];for(const pp of (posts||[])){items.push({t:pp.created_at,title:'Posted',desc:(pp.body||'').slice(0,80)});}try{for(const c of loadCheckins(id))items.push({t:c.at,title:'Checked in',desc:c.place});}catch(e){}try{const ab=loadAbout(id);if(ab?.updatedAt)items.push({t:ab.updatedAt,title:'Updated profile',desc:'Profile information updated'});}catch(e){}return items.sort((a,b)=>new Date(b.t||0)-new Date(a.t||0)).slice(0,30);}
function customHandleFor(id){try{return (loadAbout(id).customUrl||'').trim();}catch(e){return '';}}
function saveAbout(uid,about){about.updatedAt=new Date().toISOString();try{localStorage.setItem(aboutKey(uid),JSON.stringify(about));}catch(e){}try{saveProfileExtras(uid,{customUrl:about.customUrl||'',mood:about.mood||'',music:about.music||'',prompts:{q1:about.promptQ1||'',a1:about.promptA1||'',q2:about.promptQ2||'',a2:about.promptA2||''},privacy:{friends:about.privacyFriends||'public',photos:about.privacyPhotos||'public'},featured:{groups:about.featuredGroups||'',pages:about.featuredPages||'',videos:about.featuredVideos||''},updatedAt:about.updatedAt});}catch(e){}
  try{if(live&&supabase){supabase.from('profiles').update({cover_path:about.coverPath||null,work:about.work||null,education:about.education||null,location:about.location||null}).eq('id',uid).then(()=>{}).catch(()=>{});}}catch(e){}}
function compressCoverDataUrl(file){return new Promise((resolve)=>{try{const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{try{const max=1280;const scale=Math.min(1,max/Math.max(img.width,img.height));const w=Math.max(1,Math.round(img.width*scale)),h=Math.max(1,Math.round(img.height*scale));const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);resolve(c.toDataURL('image/jpeg',0.82));}catch(e){resolve(r.result);}};img.onerror=()=>resolve(r.result);img.src=r.result;};r.onerror=()=>resolve('');r.readAsDataURL(file);}catch(e){resolve('');}});}
function highlightKey(ownerId){return 'ethiogram_highlights_'+ownerId;}
function loadHighlights(ownerId){try{return JSON.parse(localStorage.getItem(highlightKey(ownerId))||'[]');}catch(e){return [];}}
function saveHighlights(ownerId,list){try{localStorage.setItem(highlightKey(ownerId),JSON.stringify(list));}catch(e){}
  try{if(live&&supabase){(async()=>{try{const rows=list.map(h=>({id:h.id.startsWith('hl_')?undefined:h.id,owner_id:ownerId,title:h.title,cover_story_id:h.coverStoryId,story_ids:h.storyIds,created_at:h.createdAt}));const clean=rows.map(r=>{const c={...r};if(!c.id)delete c.id;return c;});await supabase.from('story_highlights').upsert(clean,{onConflict:'id'});}catch(e){}})();}}catch(e){}}
function savedKey(uid){return 'ethiogram_saved_'+uid;}
function loadSaved(uid){try{return JSON.parse(localStorage.getItem(savedKey(uid))||'[]');}catch(e){return [];}}
function saveSaved(uid,list){try{localStorage.setItem(savedKey(uid),JSON.stringify(list));}catch(e){}
  try{if(live&&supabase){(async()=>{try{await supabase.from('saved_posts').delete().eq('user_id',uid);if(list.length)await supabase.from('saved_posts').insert(list.map(post_id=>({user_id:uid,post_id})));}catch(e){}})();}}catch(e){}}
function isSavedPost(postId){return state.user?loadSaved(state.user.id).includes(postId):false;}
function toggleSavedPost(postId){if(!guard())return;const list=loadSaved(state.user.id);const i=list.indexOf(postId);if(i>=0)list.splice(i,1);else list.push(postId);saveSaved(state.user.id,list);state.savedVersion++;notice(i>=0?'Removed from Saved.':'Saved. Find it in Saved (menu).','success');if(state.screen==='saved')renderSaved();const card=$(`[data-post="${CSS.escape(postId)}"]`);if(card){const b=card.querySelector('[data-action="save-post"]');if(b)b.textContent=i>=0?'Save':'Saved';}}
function groupKey(uid){return 'ethiogram_groups_'+uid;}
function loadGroups(uid){try{return JSON.parse(localStorage.getItem(groupKey(uid))||'[]');}catch(e){return [];}}
function saveGroups(uid,list){try{localStorage.setItem(groupKey(uid),JSON.stringify(list));}catch(e){}}
async function renderDiscover(){
  const host=$('#people-list'); if(host) renderPeople();
  const postsHost=$('#discover-posts'); const trendHost=$('#discover-trending'); const sugHost=$('#discover-suggested');
  const q=(state.discoverQuery||'').trim().toLowerCase();
  // trending hashtags from loaded posts (real)
  if(trendHost){const tags={};for(const p of state.posts){const matches=String(p.body||'').match(/#[\p{L}\p{N}_]+/gu)||[];for(const m of matches){tags[m]=((tags[m]||0)+1);}}const top=Object.entries(tags).sort((a,b)=>b[1]-a[1]).slice(0,8);trendHost.innerHTML=top.length?top.map(([t,n])=>`<button type="button" class="trend-chip" data-action="discover-tag" data-id="${escapeHtml(t)}">${escapeHtml(t)} <span>${n}</span></button>`).join(''):'<span class="muted small">No hashtags yet — posts with #tags will show here.</span>';}
  // suggested: not-followed people
  if(sugHost){const _evs=loadEvents().slice(0,3);const _evHtml=_evs.length?('<p class="muted small">Upcoming events: '+_evs.map(x=>escapeHtml(x.title)+' · '+escapeHtml(x.when?new Date(x.when).toLocaleDateString():'')).join(' · ')+' — <button type="button" class="text-button" data-action="open-events">Open Events</button></p>'):'';const sug=[...state.profiles.values()].filter(p=>state.user&&p.id!==state.user.id&&!state.blocked.has(p.id)&&!state.following.has(p.id)).slice(0,5);sugHost.innerHTML=sug.length?sug.map(p=>`<div class="suggested-row">${avatarMarkup(p)}<div class="suggested-copy"><button type="button" class="profile-name-link" data-action="open-profile" data-id="${escapeHtml(p.id)}">${escapeHtml(p.display_name||p.username||'Member')}</button><span class="author-handle">@${escapeHtml(p.username||'member')}</span></div><button type="button" class="button button-secondary suggested-follow" data-action="follow" data-id="${escapeHtml(p.id)}">Follow</button></div>`).join(''):'<span class="muted small">You follow everyone you can see. Tap a person below.</span>';}
  if(!postsHost) return;
  let posts=state.posts||[];
  if(live&&q){try{const {data}=await supabase.from('posts').select('id,author_id,body,media_path,media_type,created_at,moderation_hidden,is_pinned').eq('moderation_hidden',false).ilike('body',`%${q}%`).order('created_at',{ascending:false}).limit(30);if(data)posts=data;}catch(e){posts=posts.filter(p=>String(p.body||'').toLowerCase().includes(q));}}
  else if(q){posts=posts.filter(p=>String(p.body||'').toLowerCase().includes(q));}
  renderPersonal(); applyDiscoverFilters(); if(discoverFilter==='groups'){postsHost.innerHTML='<div class="empty-state"><strong>Groups</strong>Open Groups from the menu to browse your groups.</div>';} if(discoverFilter==='events'){const _evs2=loadEvents().slice(0,5);postsHost.innerHTML=_evs2.length?_evs2.map(x=>`<p class="event-row"><strong>${escapeHtml(x.title)}</strong> · ${escapeHtml(x.when?new Date(x.when).toLocaleString():'')}</p>`).join(''):'<p class="muted small">No events yet.</p>';} state.discoverPosts=posts;
  if(!q){postsHost.innerHTML=posts.length?`<p class="muted small">Latest posts. Search above matches post text too.</p>`+posts.slice(0,10).map(post=>postCard(post)).join(''):'<div class="empty-state"><strong>No posts yet</strong></div>';}
  else{postsHost.innerHTML=posts.length?posts.map(post=>postCard(post)).join(''):'<div class="empty-state"><strong>No matching posts</strong>Try another word.</div>';}
  observeMediaViews(postsHost.querySelector('.post-list'));
}
async function newHighlight(ownerId){
  if(!state.user||ownerId!==state.user.id)return;
  const byAuthor=storiesByAuthor();const list=(byAuthor.get(ownerId)||[]).slice().sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  if(!list.length){notice('Add a story first (tap + on your story circle), then save it as a highlight.');return;}
  let title;try{title=prompt('Name this highlight (e.g. My day, Work, Family)');}catch(e){title=null;}
  if(title===null)return;
  const h={id:'hl_'+Date.now()+'_'+Math.random().toString(36).slice(2,7),title:(title||'').trim()||('Highlight '+(loadHighlights(ownerId).length+1)),coverStoryId:list[list.length-1].id,storyIds:list.map(s=>s.id),createdAt:new Date().toISOString()};
  const hls=loadHighlights(ownerId);hls.push(h);saveHighlights(ownerId,hls);
  notice('Highlight saved. Tap it to replay your stories.','success');
  if(state.screen==='profile')renderProfilePosts();else if(state.screen==='member-profile')renderMemberProfile(false);
}
async function deleteHighlight(ownerId,hlId){
  if(!state.user||ownerId!==state.user.id)return;
  try{if(!confirm('Delete this highlight? Your stories stay in the 24-hour feed.'))return;}catch(e){return;}
  try{if(live&&supabase)await supabase.from('story_highlights').delete().eq('owner_id',ownerId).eq('id',hlId);}catch(e){}
  saveHighlights(ownerId,loadHighlights(ownerId).filter(x=>x.id!==hlId));
  notice('Highlight deleted.','success');
  if(state.screen==='profile')renderProfilePosts();else if(state.screen==='member-profile')renderMemberProfile(false);
}
async function cycleHighlightCover(ownerId,hlId){
  if(!state.user||ownerId!==state.user.id)return;
  const hls=loadHighlights(ownerId);const h=hls.find(x=>x.id===hlId);if(!h)return;
  const byAuthor=storiesByAuthor();const list=(byAuthor.get(ownerId)||[]).filter(s=>h.storyIds.includes(s.id)).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  if(list.length<2)return;const i=list.findIndex(s=>s.id===h.coverStoryId);h.coverStoryId=list[(i+1)%list.length].id;saveHighlights(ownerId,hls);
  if(state.screen==='profile')renderProfilePosts();else if(state.screen==='member-profile')renderMemberProfile(false);
}
function openHighlightViewer(ownerId,hlId){
  const h=loadHighlights(ownerId).find(x=>x.id===hlId);if(!h)return;
  const byAuthor=storiesByAuthor();const list=(byAuthor.get(ownerId)||[]).filter(s=>h.storyIds.includes(s.id)).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  if(!list.length){notice('Those stories have expired from the 24-hour feed.');return;}
  storyQueue=list;storyAuthors=[ownerId];storyMuted=true;
  const dialog=$('#story-viewer');if(!dialog)return;
  try{if(!dialog.open)dialog.showModal();}catch(e){dialog.setAttribute('open','');}
  showStoryAt(0);
}
function highlightCoverImg(ownerId,h){const byAuthor=storiesByAuthor();const s=(byAuthor.get(ownerId)||[]).find(x=>x.id===h.coverStoryId)||(byAuthor.get(ownerId)||[])[0];return s&&s.media?s.media:'icon-192.png';}
function setProfileTab(t){state.profileTab=t;if(state.screen==='profile')renderProfilePosts();else if(state.screen==='member-profile')renderMemberProfile(false);}
async function renderGroups(){
  const host=$('#groups-list');if(!host)return;
  if(!signed()){host.innerHTML='<div class="empty-state"><strong>Sign in to use Groups</strong>Create a group, add people and post together.</div>';return;}
  const groups=loadGroups(state.user.id);
  host.innerHTML=groups.length?groups.map(g=>`<article class="group-card card"><div class="group-card-head">${avatarMarkup(state.profile||{} )}<div class="group-card-copy"><strong>${escapeHtml(g.name)}</strong><span class="author-handle">${g.members.length} member${g.members.length===1?'':'s'} · ${g.posts.length} post${g.posts.length===1?'':'s'}</span></div></div>${g.desc?`<p class="muted small">${escapeHtml(g.desc)}</p>`:''}<div class="group-card-actions"><button type="button" class="button button-primary" data-action="group-open" data-id="${escapeHtml(g.id)}">Open</button>${g.createdBy===state.user.id?`<button type="button" class="button button-secondary" data-action="group-delete" data-id="${escapeHtml(g.id)}">Delete</button>`:`<button type="button" class="text-button" data-action="group-leave" data-id="${escapeHtml(g.id)}">Leave</button>`}</div></article>`).join(''):'<div class="empty-state"><strong>No groups yet</strong>Create your first group with the button above.</div>';
}
async function renderGroupDetail(){
  const host=$('#group-detail');if(!host)return;
  const g=loadGroups(state.user?.id||'').find(x=>x.id===state.groupId);
  if(!g){host.innerHTML='<div class="empty-state"><strong>Group not found</strong></div>';return;}
  const members=g.members.map(mid=>{const p=profileOf(mid);return `<div class="group-member-row">${avatarMarkup(p)}<button type="button" class="profile-name-link" data-action="open-profile" data-id="${escapeHtml(mid)}">${escapeHtml(p.display_name||p.username||'Member')}</button></div>`;}).join('');
  const posts=g.posts.length?g.posts.slice().reverse().map(p=>`<article class="post-card card"><div class="post-head"><div class="author-meta"><span class="author-name">${escapeHtml(profileOf(p.author_id).display_name||'Member')}</span><span class="author-handle">@${escapeHtml(profileOf(p.author_id).username||'member')}</span></div><time class="post-time">${escapeHtml(stamp(p.created_at))}</time></div><p class="post-body">${escapeHtml(p.body)}</p>${p.voiceUrl?`<div class="voice-note"><span class="wave" aria-hidden="true">${"<i></i>".repeat(14)}</span><audio controls src="${escapeHtml(p.voiceUrl)}"></audio></div>`:''}</article>`).join(''):'<div class="empty-state"><strong>No posts in this group yet</strong>Write the first one below.</div>';
  host.innerHTML=`<button type="button" class="text-button profile-back" data-action="group-back">‹ Back to Groups</button>
  <section class="member-profile-card card"><div class="member-profile-top">${avatarMarkup(state.profile||{})}<div class="member-profile-meta"><p class="eyebrow">GROUP</p><h1>${escapeHtml(g.name)}</h1><div class="author-handle">${g.members.length} members</div></div></div>${g.desc?`<p class="member-profile-bio">${escapeHtml(g.desc)}</p>`:''}</section>
  <div class="card group-add-member"><strong>Add a member</strong><p class="muted small">Pick from the community list. They join this group on this device.</p><select id="group-member-select">${[...state.profiles.values()].filter(p=>p.id!==state.user.id&&!g.members.includes(p.id)).map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.display_name||p.username||'Member')}</option>`).join('')}</select><button type="button" class="button button-secondary" data-action="group-add-member" data-id="${escapeHtml(g.id)}">Add member</button></div>
  <div class="card group-voice-row"><button type="button" id="group-voice-btn" class="button button-secondary">🎙 Hold start voice note</button><span class="muted small">Tap to start/stop. Max 60s. Plays in the group feed with waveform.</span></div><form id="group-post-form" class="card compose-v64"><label class="compose-label">Post to ${escapeHtml(g.name)}</label><textarea id="group-post-text" maxlength="2000" rows="2" placeholder="Write to the group..."></textarea><button class="button button-primary compose-submit" type="submit">Post to group</button></form>
  <div class="member-wall-heading"><div><h2>Members</h2></div></div><div class="group-members">${members||'<p class="muted small">Only you so far.</p>'}</div>
  <div class="member-wall-heading"><div><h2>Group posts</h2></div></div><div class="post-list">${posts}</div>`;
  try{const _vb=$('#group-voice-btn');if(_vb)_vb.addEventListener('click',()=>{if(gvRec&&gvRec.state==='recording')stopGroupVoice();else startGroupVoice(state.groupId);});}catch(e){}
  const form=$('#group-post-form');if(form)form.addEventListener('submit',async(e)=>{e.preventDefault();const ta=$('#group-post-text');const body=(ta.value||'').trim();if(!body)return;const groups=loadGroups(state.user.id);const gg=groups.find(x=>x.id===state.groupId);if(!gg)return;gg.posts.push({id:'gp_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),author_id:state.user.id,body,created_at:new Date().toISOString()});saveGroups(state.user.id,groups);notice('Posted to group.','success');renderGroupDetail();});
}
async function renderSaved(){
  const host=$('#saved-list');if(!host)return;
  if(!signed()){host.innerHTML='<div class="empty-state"><strong>Sign in to see Saved</strong>Tap Save on any post to keep it here.</div>';return;}
  const ids=loadSaved(state.user.id);
  let posts=state.posts.filter(p=>ids.includes(p.id));
  if(live&&ids.length){try{const {data}=await supabase.from('posts').select('id,author_id,body,media_path,media_type,created_at,moderation_hidden,is_pinned').eq('moderation_hidden',false).in('id',ids);if(data&&data.length)posts=data;}catch(e){}}
  if(!posts.length){host.innerHTML='<div class="empty-state"><strong>Nothing saved yet</strong>Tap Save on a post and it will wait for you here.</div>';return;}
  host.innerHTML=posts.map(post=>postCard(post)).join('');observeMediaViews(host.querySelector('.post-list'));
}
async function markAllNotificationsRead(){if(!signed())return;const unread=state.notifications.filter(n=>!n.read_at);if(!unread.length){notice('You are already all caught up.');return;}
  try{if(live&&supabase)await supabase.from('notifications').update({read_at:new Date().toISOString()}).eq('recipient_id',state.user.id).is('read_at',null);}catch(e){}
  state.notifications.forEach(n=>{if(!n.read_at)n.read_at=new Date().toISOString();});await renderNotifications();try{await refreshBadgeCounts();}catch(e){}notice('Marked all as read.','success');}
async function clearNotifications(){if(!signed())return;try{if(!confirm('Clear all notifications? This cannot be undone.'))return;}catch(e){return;}
  try{if(live&&supabase)await supabase.from('notifications').delete().eq('recipient_id',state.user.id);}catch(e){}
  state.notifications=[];await renderNotifications();try{await refreshBadgeCounts();}catch(e){}notice('Notifications cleared.','success');}
/* ===== end v77 full block ===== */
/* ===== v77 calling batch: group, share, record, voicemail, forwarding, captions, relay ===== */
function callSettingsKey(){return 'ethiogram_call_settings_'+(state.user?state.user.id:'guest');}
function loadCallSettings(){try{return Object.assign({forwardMode:'off',forwardTo:'',relayMode:'auto',captions:false,ringtone:'default',vibrate:true,lowBandwidth:false}, JSON.parse(localStorage.getItem(callSettingsKey())||'{}'));}catch(e){return {forwardMode:'off',forwardTo:'',relayMode:'auto',captions:false,ringtone:'default',vibrate:true,lowBandwidth:false};}}
function saveCallSettings(s){try{localStorage.setItem(callSettingsKey(), JSON.stringify(s));}catch(e){} syncCallsSettingsUI();}
function syncCallsSettingsUI(){
  const s=loadCallSettings();
  const fm=document.getElementById('call-forward-mode'); if(fm) fm.value=s.forwardMode||'off';
  const ur=document.getElementById('call-forward-user-row'); if(ur) ur.hidden=(s.forwardMode!=='user');
  const fu=document.getElementById('call-forward-user');
  if(fu && !fu.options.length){ try{ const opts=[...state.profiles.values()].filter(p=>state.user&&p.id!==state.user.id).slice(0,50).map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.display_name||p.username||'Member')}</option>`).join(''); fu.innerHTML=opts; }catch(e){} }
  if(fu && s.forwardTo) fu.value=s.forwardTo;
  const rm=document.getElementById('call-relay-mode'); if(rm) rm.value=s.relayMode||'auto';
  const ct=document.getElementById('call-captions-toggle'); if(ct) ct.checked=!!s.captions;
  const rt=document.getElementById('call-ringtone-select'); if(rt) rt.value=s.ringtone||'default';
  const vb=document.getElementById('call-vibrate-toggle'); if(vb) vb.checked=s.vibrate!==false;
  const lb=document.getElementById('call-lowband-toggle-setting'); if(lb) lb.checked=!!s.lowBandwidth;
  renderCallRecordings();
}
function applyRelayModeToConfig(){ try{ const s=loadCallSettings(); return s.relayMode==='relay'?'relay':(s.relayMode==='off'?'all':'all'); }catch(e){ return 'all'; } }
/* Group calls: mesh PCs per extra peer */
state.callPeers = state.callPeers || new Map(); // peerId -> {pc, stream, videoEl}
state.callGroupId = null;
function ensureGroupGrid(){
  const grid=document.getElementById('call-group-grid');
  if(!grid) return;
  const show = (state.callPeers.size>0);
  grid.hidden = !show;
  if(show){
    grid.innerHTML = [...state.callPeers.entries()].map(([id, info])=>{
      const p=profileOf(id); const name=escapeHtml(p.display_name||p.username||'Member');
      const muted=info.muted?' muted':''; const vOn=info.videoOn?' video on':' audio only';
      return `<div class="group-tile" data-peer="${escapeHtml(id)}"><span class="group-name">${name}${muted? ' · muted':''}</span><span class="group-state">${info.connected?'Connected':'Connecting…'} · ${vOn}</span><video data-group-video autoplay playsinline muted hidden></video></div>`;
    }).join('');
    // attach streams
    for(const [id, info] of state.callPeers){
      const v=grid.querySelector(`[data-peer="${CSS.escape(id)}"] video`);
      if(v && info.stream){ v.srcObject=info.stream; const hasV=info.stream.getVideoTracks().some(t=>t.readyState==='live'&&t.muted===false); v.hidden=!hasV; if(hasV) v.play().catch(()=>{}); }
    }
  }
}
async function addGroupParticipant(peerId){
  if(!peerId || peerId===state.callPeerId || peerId===state.user.id) return;
  if(state.callPeers.size+1>=3){ notice('Group calls support up to 4 people total (you + 3).','error'); return; }
  if(!callIsActive() || state.callState!=='connected'){ notice('Connect the call first, then add people.','error'); return; }
  if(!state.callGroupId) state.callGroupId = state.callId || ('group_'+state.user.id+'_'+Date.now());
  notice('Adding '+ (profileOf(peerId).display_name||'member') +' to the group call…','success');
  try{
    // Invite peer via signaling with groupId
    await sendVoiceCallSignal(peerId, 'group-invite', state.callGroupId, {fromCall: state.callId, kind: state.callVideoOn?'video':'audio'});
    // Create mesh PC to this peer using same local stream
    if(!state.callLocalStream){ state.callLocalStream=await withTimeout(getCallMic(),15000,'Microphone'); }
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'},{urls:'turn:openrelay.metered.ca:80',username:'openrelay',credential:'openrelay'},{urls:'turns:openrelay.metered.ca:443',username:'openrelay',credential:'openrelay'}], iceTransportPolicy: applyRelayModeToConfig(), bundlePolicy:'max-bundle', rtcpMuxPolicy:'require'});
    state.callPeers.set(peerId, {pc, stream:new MediaStream(), muted:false, videoOn:false, connected:false});
    state.callLocalStream.getTracks().forEach(t=>pc.addTrack(t, state.callLocalStream));
    pc.onicecandidate=e=>{ if(e.candidate) sendVoiceCallSignal(peerId,'candidate', state.callGroupId, {candidate:e.candidate.toJSON?.()||e.candidate}); };
    pc.ontrack=e=>{ const info=state.callPeers.get(peerId); if(!info) return; for(const t of (e.streams?.[0]?.getTracks()||[e.track])){ if(!info.stream.getTracks().some(x=>x.id===t.id)) info.stream.addTrack(t); } ensureGroupGrid(); };
    pc.onconnectionstatechange=()=>{ const info=state.callPeers.get(peerId); if(info){ info.connected = pc.connectionState==='connected'; ensureGroupGrid(); } };
    const offer=await pc.createOffer(); await pc.setLocalDescription(offer);
    await sendVoiceCallSignal(peerId,'group-offer', state.callGroupId, {sdp: pc.localDescription.toJSON?.()||pc.localDescription});
    ensureGroupGrid();
  }catch(e){ notice('Could not add participant: '+(e.message||e.name||'failed'),'error'); }
}
async function handleGroupSignal(payload, fromPeer){
  try{
    if(!payload || !fromPeer) return;
    const type=payload.type;
    if(type==='group-offer'){
      // callee side: create PC, answer
      if(!state.callLocalStream){ try{ state.callLocalStream=await withTimeout(getCallMic(),15000,'Microphone'); }catch(e){ return; } }
      let info=state.callPeers.get(fromPeer);
      if(!info){ const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'},{urls:'turn:openrelay.metered.ca:80',username:'openrelay',credential:'openrelay'},{urls:'turns:openrelay.metered.ca:443',username:'openrelay',credential:'openrelay'}], iceTransportPolicy: applyRelayModeToConfig(), bundlePolicy:'max-bundle', rtcpMuxPolicy:'require'}); info={pc, stream:new MediaStream(), muted:false, videoOn:false, connected:false}; state.callPeers.set(fromPeer, info);
        state.callLocalStream.getTracks().forEach(t=>pc.addTrack(t, state.callLocalStream));
        pc.onicecandidate=e=>{ if(e.candidate) sendVoiceCallSignal(fromPeer,'candidate', state.callGroupId||payload.callId, {candidate:e.candidate.toJSON?.()||e.candidate}); };
        pc.ontrack=e=>{ for(const t of (e.streams?.[0]?.getTracks()||[e.track])){ if(!info.stream.getTracks().some(x=>x.id===t.id)) info.stream.addTrack(t); } ensureGroupGrid(); };
        pc.onconnectionstatechange=()=>{ info.connected=pc.connectionState==='connected'; ensureGroupGrid(); };
      }
      state.callGroupId = payload.callId || state.callGroupId;
      await info.pc.setRemoteDescription(payload.sdp);
      const ans=await info.pc.createAnswer(); await info.pc.setLocalDescription(ans);
      await sendVoiceCallSignal(fromPeer,'group-answer', state.callGroupId, {sdp: info.pc.localDescription.toJSON?.()||info.pc.localDescription});
      ensureGroupGrid();
    } else if(type==='group-answer'){
      const info=state.callPeers.get(fromPeer); if(!info || !info.pc) return;
      await info.pc.setRemoteDescription(payload.sdp);
    } else if(type==='candidate'){
      const info=state.callPeers.get(fromPeer); if(!info || !info.pc) return;
      try{ await info.pc.addIceCandidate(payload.candidate); }catch(e){}
    }
  }catch(e){ try{console.warn('[group call signal]',e);}catch(_){} }
}
function closeGroupPeers(){ try{ for(const [id, info] of state.callPeers){ try{ info.pc?.close?.(); }catch(e){} } state.callPeers.clear(); state.callGroupId=null; const g=document.getElementById('call-group-grid'); if(g){ g.hidden=true; g.innerHTML=''; } }catch(e){} }
/* Screen share */
let sharingStream=null, sharingPrevTrack=null;
async function toggleScreenShare(){
  const btn=document.querySelector('[data-action="screen-share"]');
  if(sharingStream){
    // stop share, restore camera
    try{ sharingStream.getTracks().forEach(t=>t.stop()); }catch(e){}
    const prev=sharingPrevTrack; sharingStream=null; sharingPrevTrack=null;
    if(state.callPc && state.callVideoSender && prev && prev.readyState==='live'){ try{ await state.callVideoSender.replaceTrack(prev); }catch(e){} }
    if(state.callVideoTrack && state.callVideoTrack.readyState==='live' && state.callPc && state.callVideoSender){ try{ await state.callVideoSender.replaceTrack(state.callVideoTrack); }catch(e){} }
    try{ if(btn){ btn.setAttribute('aria-pressed','false'); btn.querySelector('.call-lbl').textContent='Share'; } }catch(e){}
    notice('Screen share ended. Camera restored.','success');
    return;
  }
  if(!callIsActive() || state.callState!=='connected'){ notice('Connect first, then share your screen.','error'); return; }
  if(!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia){ notice('Screen share is not supported in this browser/WebView. On Galaxy, share from your screen recorder instead — the call stays open.','error'); return; }
  try{
    const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:15}, audio:false});
    sharingStream=stream; sharingPrevTrack=state.callVideoTrack;
    const track=stream.getVideoTracks()[0];
    if(state.callPc && state.callVideoSender){ await state.callVideoSender.replaceTrack(track); }
    else if(state.callPc){ state.callVideoSender=state.callPc.addTrack(track, stream); await renegotiateCall().catch(()=>{}); }
    track.addEventListener('ended', ()=>{ if(sharingStream) toggleScreenShare(); });
    try{ if(btn){ btn.setAttribute('aria-pressed','true'); btn.querySelector('.call-lbl').textContent='End share'; } }catch(e){}
    notice('Sharing your screen. Tap Share again to stop.','success');
  }catch(e){ notice('Could not start screen share: '+(e.name||e.message||'denied'),'error'); }
}
/* Call recording */
let callRecorder=null, callRecordChunks=null, callRecordStart=0, callRecordKind='audio';
function recordingsKey(){return 'ethiogram_recordings_'+(state.user?state.user.id:'guest');}
function loadRecordings(){try{return JSON.parse(localStorage.getItem(recordingsKey())||'[]');}catch(e){return [];}}
function saveRecordings(list){try{localStorage.setItem(recordingsKey(), JSON.stringify(list.slice(0,10)));}catch(e){ try{ localStorage.setItem(recordingsKey(), JSON.stringify(list.slice(0,3))); }catch(_){}} renderCallRecordings();}
function renderCallRecordings(){
  const html = loadRecordings().map((r,i)=>`<div class="recording-row"><div class="recording-copy"><strong>${escapeHtml(r.title||'Recording')}</strong><span class="muted small">${escapeHtml(r.when||'')} · ${escapeHtml(r.kind||'audio')} · ${r.dur||'?'}s · with ${escapeHtml(r.peerName||'peer')}</span></div>${r.url?`<audio controls class="recording-audio" src="${escapeHtml(r.url)}"></audio>`:''}<button type="button" class="text-button warn" data-action="recording-delete" data-id="${escapeHtml(r.id)}">Delete</button></div>`).join('');
  const host=document.getElementById('call-recordings-list');
  if(host) host.innerHTML = html || '<div class="empty-state"><strong>No recordings yet</strong></div>';
  const host2=document.getElementById('call-recordings-settings-list');
  if(host2) host2.innerHTML = html || '<p class="muted small">No recordings yet. Tap Record during a call.</p>';
}
async function toggleCallRecord(){
  const btn=document.querySelector('[data-action="call-record"]');
  if(callRecorder && callRecorder.state==='recording'){ try{ callRecorder.stop(); }catch(e){} return; }
  if(!callIsActive() || state.callState!=='connected'){ notice('Connect first, then record.','error'); return; }
  try{
    const streams=[state.callLocalStream, state.callRemoteStream].filter(Boolean);
    if(!streams.length){ notice('No audio to record yet.','error'); return; }
    // Mix local+remote via WebAudio destination if possible; fallback to local only
    let mixStream=null;
    try{
      const ctx=ensureCallAudioCtx ? ensureCallAudioCtx() : (state.callAudioCtx || new (window.AudioContext||window.webkitAudioContext)());
      const dest=ctx.createMediaStreamDestination();
      for(const s of streams){ try{ for(const t of s.getAudioTracks()){ const src=ctx.createMediaStreamSource(new MediaStream([t])); src.connect(dest); } }catch(e){} }
      // add video if present
      const vids=[...streams].flatMap(s=>s.getVideoTracks()); if(vids.length) mixStream=new MediaStream([...dest.stream.getAudioTracks(), vids[0]]); else mixStream=dest.stream;
    }catch(e){ mixStream=streams[0]; }
    const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(m=>{ try{ return MediaRecorder.isTypeSupported(m);}catch(e){return false;} })||'';
    callRecorder=new MediaRecorder(mixStream, mime?{mimeType:mime}:undefined);
    callRecordChunks=[]; callRecordStart=Date.now(); callRecordKind = mixStream.getVideoTracks().length?'video':'audio';
    callRecorder.ondataavailable=e=>{ if(e.data&&e.data.size) callRecordChunks.push(e.data); };
    callRecorder.onstop=async()=>{
      const dur=Math.max(1, Math.round((Date.now()-callRecordStart)/1000));
      const blob=new Blob(callRecordChunks, {type: callRecorder.mimeType||'audio/webm'});
      // Persist as dataURL if small, else objectURL (session only)
      let url='';
      try{ if(blob.size<1.5*1024*1024){ url=await new Promise(res=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.readAsDataURL(blob); }); } else { url=URL.createObjectURL(blob); } }catch(e){ url=URL.createObjectURL(blob); }
      const rec={id:'rec_'+Date.now(), title:'Call with '+(profileOf(state.callPeerId).display_name||'peer'), when:new Date().toLocaleString(), dur, kind:callRecordKind, peerName:profileOf(state.callPeerId).display_name||'peer', url, mime: blob.type};
      const list=loadRecordings(); list.unshift(rec); saveRecordings(list);
      notice('Recording saved ('+dur+'s). Find it in Calls > Recordings or Settings > Calls.','success');
      try{ if(btn){ btn.setAttribute('aria-pressed','false'); btn.querySelector('.call-lbl').textContent='Record'; } }catch(e){}
      callRecorder=null;
    };
    callRecorder.start();
    try{ if(btn){ btn.setAttribute('aria-pressed','true'); btn.querySelector('.call-lbl').textContent='Stop ●'; } }catch(e){}
    notice('Recording… tap Record again to stop.','success');
    setTimeout(()=>{ if(callRecorder && callRecorder.state==='recording'){ try{ callRecorder.stop(); }catch(e){} } }, 5*60*1000);
  }catch(e){ notice('Could not start recording: '+(e.message||e.name||'failed'),'error'); }
}
/* Voicemail */
async function recordVoicemail(peerId, callId){
  if(!guard()) return;
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ notice('Voicemail recording is not supported here.','error'); return; }
  let stream, rec, chunks=[], start=Date.now();
  try{ stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}}); }catch(e){ notice('Microphone could not start for voicemail: '+(e.name||e.message||'denied'),'error'); return; }
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(m=>{ try{return MediaRecorder.isTypeSupported(m);}catch(e){return false;} })||'';
  rec=new MediaRecorder(stream, mime?{mimeType:mime}:undefined);
  rec.ondataavailable=e=>{ if(e.data&&e.data.size) chunks.push(e.data); };
  let finished=false;
  const stopAndSend=async()=>{
    if(finished) return; finished=true;
    try{ if(rec.state==='recording') rec.stop(); }catch(e){}
    stream.getTracks().forEach(t=>t.stop());
    const blob=new Blob(chunks, {type: rec.mimeType||'audio/webm'});
    if(!blob.size){ notice('Voicemail was empty — not sent.','error'); return; }
    let url='';
    try{ url=await new Promise(res=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.readAsDataURL(blob); }); }catch(e){}
    const dur=Math.max(1, Math.round((Date.now()-start)/1000));
    // Deliver as chat message + log via direct_messages if live, else local
    const peerName=profileOf(peerId).display_name||'caller';
    const body='🎙 Voicemail ('+dur+'s) for missed call — tap to play.';
    try{ if(live&&supabase) await supabase.from('direct_messages').insert({sender_id:state.user.id, recipient_id:peerId, body, attachment_type:'voice', attachment_path:null, is_voicemail:true, voice_data:url.slice(0,4000000)}); }catch(e){}
    // Local log in callRows / recordings-like list
    try{ const list=loadRecordings(); list.unshift({id:'vm_'+Date.now(), title:'Voicemail from '+peerName, when:new Date().toLocaleString(), dur, kind:'voicemail', peerName, url, mime:blob.type}); saveRecordings(list); }catch(e){}
    notice('Voicemail sent to '+peerName+'. It also appears in Calls.','success');
  };
  rec.onstop=stopAndSend;
  const ok=(()=>{ try{ return confirm('Record voicemail (up to 30s)? Tap OK to start, then speak. The message sends when you stop.'); }catch(e){ return true; } })();
  if(!ok){ stream.getTracks().forEach(t=>t.stop()); return; }
  rec.start(); notice('Recording voicemail… tap again to stop (30s max).','success');
  const timer=setTimeout(()=>{ if(rec.state==='recording') rec.stop(); }, 30000);
  // Tap notification to stop: reuse record button area via prompt-less double action - use notice + second confirm on next tap via global flag
  window.__voicemailStop=()=>{ clearTimeout(timer); if(rec.state==='recording') rec.stop(); };
  setTimeout(()=>notice('Voicemail recording — tap Record (or wait 30s) to send.','success'), 500);
}
/* Forwarding check on incoming */
async function checkCallForwarding(callerId, callId){
  const s=loadCallSettings();
  if(s.forwardMode==='off') return false;
  if(s.forwardMode==='voicemail'){
    try{ await supabase.from('direct_calls').update({status:'missed', ended_at:new Date().toISOString()}).eq('id',callId); }catch(e){}
    notice('Call forwarded to voicemail.','success');
    // Prompt voicemail recording after a beat
    setTimeout(()=>{ try{ recordVoicemail(callerId, callId); }catch(e){} }, 800);
    return true;
  }
  if(s.forwardMode==='user' && s.forwardTo && s.forwardTo!==callerId){
    try{ await supabase.from('direct_calls').update({status:'missed'}).eq('id',callId); }catch(e){}
    notice('Forwarding call to '+(profileOf(s.forwardTo).display_name||'person')+'…','success');
    try{ await startVoiceCall(s.forwardTo, 'audio'); }catch(e){}
    return true;
  }
  return false;
}
/* Live captions */
let captionRec=null, captionOn=false;
function setCaptionBar(show, text){
  const bar=document.getElementById('call-caption-bar'); const el=document.getElementById('call-caption-text');
  if(!bar||!el) return; bar.hidden=!show; if(text!=null) el.textContent=text;
}
function toggleCaptions(){
  const btn=document.querySelector('[data-action="call-captions"]');
  if(captionOn && captionRec){ try{ captionRec.stop(); }catch(e){} captionOn=false; setCaptionBar(false); try{ if(btn) btn.setAttribute('aria-pressed','false'); }catch(e){} notice('Captions off.','success'); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(!SR){ setCaptionBar(true, 'Captions are not supported in this browser/WebView — they stay off here.'); try{ if(btn) btn.setAttribute('aria-pressed','true'); }catch(e){} setTimeout(()=>setCaptionBar(false), 4000); return; }
  try{
    captionRec=new SR(); captionRec.lang = (loadCallSettings()&&navigator.language==='am'?'am-ET':'en-US'); captionRec.interimResults=true; captionRec.continuous=true;
    captionRec.onresult=(e)=>{ let txt=''; for(const r of e.results) txt+=r[0].transcript; setCaptionBar(true, 'CC: '+txt); };
    captionRec.onerror=(e)=>{ setCaptionBar(true, 'Captions paused ('+(e.error||'error')+').'); };
    captionRec.onend=()=>{ if(captionOn){ try{ captionRec.start(); }catch(e){} } };
    captionRec.start(); captionOn=true; setCaptionBar(true, 'Captions on — listening…');
    try{ if(btn) btn.setAttribute('aria-pressed','true'); }catch(e){}
    // persist setting
    const s=loadCallSettings(); s.captions=true; saveCallSettings(s);
  }catch(e){ notice('Could not start captions: '+(e.message||'failed'),'error'); }
}
function stopCaptions(){ try{ if(captionRec){ captionOn=false; captionRec.stop(); } }catch(e){} setCaptionBar(false); }
/* end calling batch */
/* ===== v77 overall UX: search/feed/post/profile/share/personal/trust ===== */
function uxKey(suffix){return 'ethiogram_ux_'+suffix+'_'+(state.user?state.user.id:'guest');}
function loadList(suffix){try{return JSON.parse(localStorage.getItem(uxKey(suffix))||'[]');}catch(e){return [];}}
function saveList(suffix,v){try{localStorage.setItem(uxKey(suffix),JSON.stringify(v));}catch(e){}}
function loadMap(suffix){try{return JSON.parse(localStorage.getItem(uxKey(suffix))||'{}');}catch(e){return {};}}
function saveMap(suffix,v){try{localStorage.setItem(uxKey(suffix),JSON.stringify(v));}catch(e){}}
/* Feed controls */
function isHiddenPost(id){return loadList('hidden').includes(id);}
function isSnoozedAuthor(id){const m=loadMap('snooze');const until=m[id]||0;return until>Date.now();}
function hidePost(id){const l=loadList('hidden');if(!l.includes(id)){l.push(id);saveList('hidden',l);}try{if(live&&supabase)supabase.from('feed_controls').insert({user_id:state.user.id,post_id:id,action:'hide'}).then(()=>{}).catch(()=>{});}catch(e){}notice('Post hidden. You will not see it again.','success');renderFeed();renderDiscover();}
function snoozeAuthor(uid){const m=loadMap('snooze');m[uid]=Date.now()+7*24*60*60*1000;saveMap('snooze',m);try{if(live&&supabase)supabase.from('feed_controls').insert({user_id:state.user.id,post_id:uid,action:'snooze'}).then(()=>{}).catch(()=>{});}catch(e){}notice('Snoozed for 7 days. You can unfollow to unsnooze.','success');renderFeed();}
function pinOwnPost(id){const post=state.posts.find(p=>p.id===id);if(!post||!state.user||post.author_id!==state.user.id)return;(async()=>{try{if(live){const {error}=await supabase.from('posts').update({is_pinned:true}).eq('id',id);if(error)throw error;}const local=state.posts.find(p=>p.id===id);if(local)local.is_pinned=true;notice('Pinned to top of feed.','success');await renderFeed();}catch(e){notice(e.message||'Could not pin.','error');}})();}
function postExtras(){return loadMap('extras');}
function pollVotes(){return loadMap('pollvotes');}
function castPollVote(postId,idx){const v=pollVotes();const ex=postExtras()[postId];if(!ex||!ex.poll)return;const arr=v[postId]||[];if(arr.includes(idx)){v[postId]=arr.filter(x=>x!==idx);}else{v[postId]=[...arr,idx];}saveMap('pollvotes',v);haptic(10);renderFeed();renderDiscover();}
function pollHtml(post,ex){if(!ex||!ex.poll)return '';const votes=pollVotes()[post.id]||[];const total=Math.max(1,votes.length);return `<div class="poll-box">${ex.poll.options.map((o,i)=>{const mine=votes.includes(i);const pct=Math.round((votes.filter(x=>x===i).length/total)*100);return `<button type="button" class="poll-opt-row ${mine?'mine':''}" data-action="poll-vote" data-id="${escapeHtml(post.id)}" data-idx="${i}" aria-pressed="${mine}"><span class="poll-opt-label">${escapeHtml(o)}</span><span class="poll-bar"><i style="width:${pct}%"></i></span><span class="poll-pct">${total>1||votes.length?pct+'%':''}</span></button>`;}).join('')}<span class="muted small">${votes.length} vote${votes.length===1?'':'s'} on this device</span></div>`;}
function metaBadges(post,ex){const b=[];if(post.is_pinned)b.push('📌 Pinned');if(ex&&ex.location)b.push('📍 '+ex.location);if(ex&&ex.tags)b.push('🏷 '+ex.tags);if(ex&&ex.privacy&&ex.privacy!=='public')b.push(ex.privacy==='followers'?'👥 Followers':'🔒 Only me');return b.length?`<div class="post-meta-badges">${b.map(x=>`<span>${escapeHtml(x)}</span>`).join('')}</div>`:'';}
function markSeenCatchup(){try{localStorage.setItem(uxKey('seen_at'),String(Date.now()));}catch(e){}const el=document.getElementById('feed-catchup');if(el)el.hidden=true;notice('Marked as seen.','success');haptic(8);}
function topicList(){const tags={};for(const p of state.posts){const ms=String(p.body||'').match(/#[\p{L}\p{N}_]+/gu)||[];for(const m of ms)tags[m]=((tags[m]||0)+1);}return Object.entries(tags).sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]);}
function followedTopics(){return loadList('topics');}
function toggleTopic(t){let l=followedTopics();if(l.includes(t))l=l.filter(x=>x!==t);else l.push(t);saveList('topics',l);renderTopicBar();}
function renderTopicBar(){const host=document.getElementById('topic-follow-bar');if(!host)return;const topics=topicList();const f=followedTopics();host.innerHTML=topics.length?('<span class="muted small">Follow topics:</span>'+topics.map(t=>`<button type="button" class="topic-chip ${f.includes(t)?'on':''}" data-action="topic-follow" data-id="${escapeHtml(t)}" aria-pressed="${f.includes(t)}">${escapeHtml(t)} ${f.includes(t)?'✓':'+'}</button>`).join('')):'';}
/* Search power */
let discoverFilter='all';
function pushRecent(q){if(!q)return;let l=loadList('recent').filter(x=>x.toLowerCase()!==q.toLowerCase());l.unshift(q);l=l.slice(0,8);saveList('recent',l);renderRecent();}
function renderRecent(){const host=document.getElementById('recent-searches');if(!host)return;const l=loadList('recent');host.innerHTML=l.length?('<span class="muted small">Recent:</span>'+l.map(x=>`<button type="button" class="recent-chip" data-action="recent-search" data-id="${escapeHtml(x)}">${escapeHtml(x)}</button>`).join('')+`<button type="button" class="text-button" data-action="clear-recent">Clear</button>`):'';}
function applyDiscoverFilters(){const people=document.getElementById('people-list');const posts=document.getElementById('discover-posts');const groupsCard=document.querySelector('[data-screen="discover"] .discover-card:nth-of-type(2)');try{if(people)people.style.display=(discoverFilter==='all'||discoverFilter==='people')?'':'none';if(posts)posts.style.display=(discoverFilter==='all'||discoverFilter==='posts')?'':'none';}catch(e){}}
function voiceSearch(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;const btn=document.getElementById('voice-search-btn');if(!SR){notice('Voice search not supported on this device/browser. Type to search.','error');return;}try{const rec=new SR();rec.lang=navigator.language||'en-US';rec.interimResults=false;if(btn)btn.textContent='🎤 Listening…';rec.onresult=(e)=>{const t=e.results[0][0].transcript||'';const inp=document.getElementById('people-search');if(inp){inp.value=t;state.discoverQuery=t;pushRecent(t);renderDiscover();}};rec.onerror=()=>{notice('Voice search failed. Type to search.','error');};rec.onend=()=>{if(btn)btn.textContent='🎤 Voice';};rec.start();}catch(e){notice('Voice search failed. Type to search.','error');if(btn)btn.textContent='🎤 Voice';}}
/* Profile extras */
function frameClass(){try{return localStorage.getItem(uxKey('frame'))||'';}catch(e){return '';}}
function applyFrame(){const f=frameClass();document.querySelectorAll('.fb-avatar-wrap .avatar, #compose-avatar').forEach(el=>{el.classList.remove('frame-gold','frame-blue','frame-rainbow','frame-rose');if(f)el.classList.add('frame-'+f);});}
function mutualIds(meId,targetId){try{const meFollowers=new Set();for(const p of state.profiles.values()){}return [];}catch(e){return [];}}
function mutualList(meId,targetId){const out=[];try{const profiles=[...state.profiles.values()];const myFollowing=new Set(followingIdsFor(meId));const targetFollowing=new Set(followingIdsFor(targetId));for(const id of myFollowing){if(targetFollowing.has(id))out.push(id);}}catch(e){}return out;}
function followingIdsFor(uid){try{if(uid===state.user?.id)return [...state.following];const m=loadMap('follows');return m[uid]||[];}catch(e){return [];}}
function featuredPhotos(posts){return posts.filter(p=>p.media_path).slice(0,6);}
/* Share */
let shareUrl='';
function openShareSheet(){const u=location.origin+location.pathname+'?profile='+(state.user?state.user.id:'');shareUrl=u;const dlg=document.getElementById('share-dialog');const lt=document.getElementById('share-link-text');if(lt)lt.textContent='@'+((state.profile&&state.profile.username)||'you')+' · '+u;drawQr();try{if(dlg&&!dlg.open)dlg.showModal();}catch(e){if(dlg)dlg.setAttribute('open','');}}
function drawQr(){try{const img=document.getElementById('ux-qr-img');if(img){img.src='https://api.qrserver.com/v1/create-qr-code/?size=180x180&color=0b2d44&data='+encodeURIComponent(shareUrl||'Ethiogram');img.style.display='block';}}catch(e){} const c=document.getElementById('ux-qr-canvas');if(!c)return;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,180,180);let h=0;for(const ch of (shareUrl||'Ethiogram'))h=(h*31+ch.charCodeAt(0))>>>0;const n=21;const cell=180/n;ctx.fillStyle='#0b2d44';let rnd=h||12345;for(let y=0;y<n;y++)for(let x=0;x<n;x++){rnd=(rnd*1664525+1013904223)>>>0;if(rnd%2===0)continue;ctx.fillRect(Math.floor(x*cell),Math.floor(y*cell),Math.ceil(cell),Math.ceil(cell));}ctx.fillStyle='#62B5F0';ctx.fillRect(70,70,40,40);ctx.fillStyle='#fff';ctx.fillRect(74,74,32,32);ctx.fillStyle='#0b2d44';ctx.font='bold 20px sans-serif';ctx.textAlign='center';ctx.fillText('E',90,96);}
function copyShareLink(){try{navigator.clipboard&&navigator.clipboard.writeText(shareUrl).then(()=>notice('Link copied.','success'),()=>notice('Link: '+shareUrl));}catch(e){notice('Link: '+shareUrl);}}
function nativeShare(){try{if(navigator.share){navigator.share({title:'Ethiogram',text:'Find me on Ethiogram',url:shareUrl});}else copyShareLink();}catch(e){}}
/* Feedback + shake */
function openFeedback(){const d=document.getElementById('feedback-dialog');try{if(d&&!d.open)d.showModal();}catch(e){if(d)d.setAttribute('open','');}}
function sendFeedback(kind,text){const rec={id:'fb_'+Date.now(),kind,text,at:new Date().toISOString(),screen:state.screen};let l=loadList('feedback');l.push(rec);saveList('feedback',l);try{if(live&&supabase)supabase.from('feedback').insert({user_id:state.user?state.user.id:null,kind,text,screen:state.screen}).then(()=>{}).catch(()=>{});}catch(e){}notice('Feedback sent. Thank you.','success');}
let lastShake=0;
function bindShake(){try{window.addEventListener('devicemotion',(e)=>{const a=e.accelerationIncludingGravity;if(!a)return;const mag=Math.sqrt((a.x||0)*(a.x||0)+(a.y||0)*(a.y||0)+(a.z||0)*(a.z||0));const now=Date.now();if(mag>28&&now-lastShake>3000){lastShake=now;openFeedback();}});}catch(e){}}
/* Personalization */
function renderPersonal(){const sug=document.getElementById('friend-suggestions');if(sug){try{const following=new Set(state.following);const cand=[];for(const p of state.profiles.values()){if(!state.user||p.id===state.user.id||following.has(p.id)||state.blocked.has(p.id))continue;let mutual=0;for(const fid of following){const ff=followingIdsFor(fid);if(ff.includes(p.id))mutual++;}if(mutual>0)cand.push({p,mutual});}cand.sort((a,b)=>b.mutual-a.mutual);sug.innerHTML=cand.length?cand.slice(0,5).map(x=>`<div class="suggested-row">${avatarMarkup(x.p)}<div class="suggested-copy"><button type="button" class="profile-name-link" data-action="open-profile" data-id="${escapeHtml(x.p.id)}">${escapeHtml(x.p.display_name||x.p.username||'Member')}</button><span class="author-handle">${x.mutual} mutual</span></div><button type="button" class="button button-secondary suggested-follow" data-action="follow" data-id="${escapeHtml(x.p.id)}">Follow</button></div>`).join(''):'<span class="muted small">Follow people and mutual friends will appear here.</span>';}catch(e){}}const bd=document.getElementById('birthdays-list');if(bd){try{const now=new Date();const week=new Date(now.getTime()+7*24*60*60*1000);const list=[...state.profiles.values()].filter(p=>{const b=loadAbout(p.id).birthday;if(!b)return false;const d=new Date(b);if(isNaN(d.getTime()))return false;const thisY=new Date(now.getFullYear(),d.getMonth(),d.getDate());return thisY>=now&&thisY<=week;});bd.innerHTML=list.length?list.map(p=>`<div class="suggested-row">${avatarMarkup(p)}<div class="suggested-copy"><strong>🎂 ${escapeHtml(p.display_name||p.username||'Member')}</strong><span class="author-handle">${escapeHtml(loadAbout(p.id).birthday)}</span></div><button type="button" class="button button-secondary" data-action="open-profile" data-id="${escapeHtml(p.id)}">View</button></div>`).join(''):'<span class="muted small">No birthdays this week. Birthdays are set in Edit profile.</span>';}catch(e){}}const mem=document.getElementById('memories-list');if(mem){try{const now=new Date();const target=new Date(now);target.setFullYear(now.getFullYear()-1);const y=target.getFullYear(),m=target.getMonth(),d=target.getDate();const list=state.posts.filter(p=>{const pd=new Date(p.created_at);return pd.getFullYear()===y&&pd.getMonth()===m&&pd.getDate()===d;});mem.innerHTML=list.length?list.slice(0,3).map(p=>`<p class="muted small">📸 ${escapeHtml(stamp(p.created_at))} · ${escapeHtml((p.body||'').slice(0,80))}</p>`).join(''):'<span class="muted small">No memories from a year ago today yet.</span>';}catch(e){}}}
/* end UX helpers */

/* ===== v77 UI/UX batch: pull-refresh, skeleton, haptic, empty art, onboarding, a11y, micro-anim ===== */
function pageSettingsKey(){return 'ethiogram_page_settings_'+(state.user?state.user.id:'guest');}
function loadPageSettings(){try{return Object.assign({haptic:true, contrast:false}, JSON.parse(localStorage.getItem(pageSettingsKey())||'{}'));}catch(e){return {haptic:true, contrast:false};}}
function savePageSettings(s){try{localStorage.setItem(pageSettingsKey(), JSON.stringify(s));}catch(e){}}
function haptic(pattern){
  try{
    const s=loadPageSettings();
    if(s.haptic===false) return;
    if(navigator.vibrate) navigator.vibrate(pattern||10);
    try{ window.EthiogramHaptic && window.EthiogramHaptic.vibrate && window.EthiogramHaptic.vibrate(pattern||10); }catch(e){}
    try{ window.AndroidHaptic && window.AndroidHaptic.vibrate && window.AndroidHaptic.vibrate(pattern||10); }catch(e){}
  }catch(e){}
}
function applyPageSettings(){
  try{
    const s=loadPageSettings();
    document.body.classList.toggle('high-contrast', !!s.contrast);
    const hc=document.getElementById('appearance-contrast'); if(hc) hc.checked=!!s.contrast;
    const hp=document.getElementById('appearance-haptic'); if(hp) hp.checked=s.haptic!==false;
    const dark=document.getElementById('appearance-dark'); if(dark) dark.checked=document.body.classList.contains('dark');
  }catch(e){}
}
/* Skeleton helpers */
function showSkeleton(target, html){
  try{ if(!target) return; target.dataset._prevHtml=target.innerHTML; target.innerHTML=html||SKELETON_HTML; }catch(e){}
}
function restoreSkeleton(target){
  try{ if(target && target.dataset._prevHtml!=null){ target.innerHTML=target.dataset._prevHtml; delete target.dataset._prevHtml; } }catch(e){}
}
/* Pull-to-refresh: touch pull on Home/Discover/Notifications + refresh buttons */
let ptrState={active:false, startY:0, screen:'feed'};
function setPtrBusy(screen, busy){
  const bar=document.getElementById(screen==='feed'?'ptr-bar-feed':screen==='discover'?'ptr-bar-discover':'ptr-bar-notif');
  if(bar) bar.hidden=!busy;
}
async function pullRefresh(screen){
  if(ptrState.active) return; ptrState.active=true; setPtrBusy(screen, true);
  try{
    if(screen==='feed'){ await renderFeed(true); }
    else if(screen==='discover'){ await renderDiscover(); }
    else if(screen==='notifications'){ await renderNotifications(); }
    else if(screen==='saved'){ await renderSaved(); }
    else if(screen==='groups'){ await renderGroups(); }
  }catch(e){} finally{ setPtrBusy(screen, false); ptrState.active=false; haptic(8); }
}
function bindPullRefresh(){
  const attach=(el, screen)=>{
    if(!el || el.dataset.ptrBound) return; el.dataset.ptrBound='1';
    let touchY=null;
    el.addEventListener('touchstart', (e)=>{ if(el.scrollTop<=0) touchY=e.touches[0].clientY; }, {passive:true});
    el.addEventListener('touchmove', (e)=>{ if(touchY==null) return; const dy=e.touches[0].clientY-touchY; if(dy>90 && el.scrollTop<=0){ /* pulling */ } }, {passive:true});
    el.addEventListener('touchend', (e)=>{ if(touchY==null) return; const dy=(e.changedTouches[0].clientY-touchY); if(dy>110 && el.scrollTop<=0){ pullRefresh(screen); } touchY=null; }, {passive:true});
  };
  try{
    attach(document.getElementById('feed-list'), 'feed');
    const d=document.getElementById('people-search'); if(d) attach(d.closest('.ptr-target')||d, 'discover');
    const n=document.getElementById('notification-list'); if(n) attach(n, 'notifications');
  }catch(e){}
}
/* Empty states with art + CTA */
function emptyArtHtml(title, sub, ctaText, ctaAction){
  return `<div class="empty-art"><img src="icon-192.png" alt="Ethiogram" style="width:56px;height:56px;border-radius:14px"></div><strong>${escapeHtml(title)}</strong><span class="muted small" style="display:block;margin:6px 0 10px">${escapeHtml(sub)}</span>${ctaText?`<button type="button" class="button button-primary" data-action="${escapeHtml(ctaAction||'refresh-feed')}">${escapeHtml(ctaText)}</button>`:''}`;
}
function enhanceEmptyStates(){
  try{
    // Posts empty: handled in renderFeed via template below; here add art to static empty states
    const map={
      'call-history-list':['No calls yet','Tap New call above to start a voice or video call.','New call','open-calls'],
      'saved-list':['Nothing saved yet','Tap Save on any post to keep it here for later.','Discover posts','discover'],
      'groups-list':['No groups yet','Create your first group above and add people.','Create group','focus-group-form'],
      'live-list':['No live sessions yet','Start the camera above to create your first live post.','Go live','live-start'],
      'market-list':['No items found','List the first item above with a price in ETB.','Sell an item','focus-market-form']
    };
  }catch(e){}
}
/* Onboarding tour */
const ONBOARD_STEPS=[
  {title:'Stories', text:'Tap your + to add a story. Friends with active stories appear as rings — tap to watch. Your own story stays until it expires in 24h.', art:'◉'},
  {title:'Post', text:'Tap "What\'s on your mind?" to write, add a photo or video, pick a Feeling, and Post. Saved posts live in Saved (menu).', art:'✎'},
  {title:'Call', text:'Open Calls, tap a person, choose audio or video. Group calls, screen share, record, captions and voicemail are in the call panel.', art:'☎'}
];
let onboardStep=0;
function onboardKey(){ return 'ethiogram_onboarded_'+(state.user?state.user.id:'guest'); }
function showOnboarding(){
  const dlg=document.getElementById('onboarding-dialog'); if(!dlg) return;
  onboardStep=0; renderOnboardingStep();
  try{ if(typeof dlg.showModal==='function' && !dlg.open) dlg.showModal(); else dlg.setAttribute('open',''); }catch(e){ dlg.setAttribute('open',''); }
}
function renderOnboardingStep(){
  const s=ONBOARD_STEPS[onboardStep]; if(!s) return;
  const t=document.getElementById('onboarding-title'); if(t) t.textContent=s.title;
  const x=document.getElementById('onboarding-text'); if(x) x.textContent=s.text;
  const art=document.getElementById('onboarding-art'); if(art) art.innerHTML=`<img src="icon-192.png" alt="Ethiogram" style="width:72px;height:72px;border-radius:18px"><div class="onboarding-emoji" aria-hidden="true">${s.art}</div>`;
  document.querySelectorAll('.onboarding-dot').forEach((d,i)=>{ d.classList.toggle('active', i===onboardStep); d.setAttribute('aria-selected', String(i===onboardStep)); });
  const next=document.getElementById('onboarding-next'); if(next) next.textContent = (onboardStep===ONBOARD_STEPS.length-1?'Done':'Next');
}
function closeOnboarding(){
  const dlg=document.getElementById('onboarding-dialog'); if(!dlg) return;
  try{ localStorage.setItem(onboardKey(),'1'); }catch(e){}
  try{ if(dlg.close) dlg.close(); }catch(e){} dlg.removeAttribute('open');
}
function maybeShowOnboarding(){
  try{ if(localStorage.getItem(onboardKey())) return; setTimeout(showOnboarding, 600); }catch(e){}
}
/* Micro-animation helpers */
function heartBurst(btn){
  try{
    if(!btn) return;
    btn.classList.remove('heart-burst'); void btn.offsetWidth; btn.classList.add('heart-burst');
    setTimeout(()=>btn.classList.remove('heart-burst'), 600);
  }catch(e){}
}
/* end UI/UX batch */


/* ===== v77 full 2: Live / Marketplace / Events / Offline / Voice groups ===== */
function marketKey(){return 'ethiogram_market_'+(state.user?state.user.id:'guest');}
function loadMarket(){try{return JSON.parse(localStorage.getItem(marketKey())||'[]');}catch(e){return [];}}
function saveMarket(list){try{localStorage.setItem(marketKey(),JSON.stringify(list));}catch(e){}
  try{if(live&&supabase){(async()=>{try{await supabase.from('marketplace_items').delete().eq('seller_id',state.user.id);if(list.length)await supabase.from('marketplace_items').insert(list.map(x=>({id:x.id,seller_id:x.seller_id,title:x.title,price_etb:x.price,location:x.loc,description:x.desc,photo:x.photo,sold:x.sold,created_at:x.createdAt})));}catch(e){}})();}}catch(e){}}
let marketPhotoData=null;
async function renderMarketplace(){
  const host=$('#market-list');if(!host)return;
  if(!signed()){host.innerHTML='<div class="empty-state"><strong>Sign in to use Marketplace</strong>List items and message sellers.</div>';return;}
  const q=($('#market-search')?.value||'').trim().toLowerCase();
  let items=loadMarket();
  if(live){try{const {data}=await supabase.from('marketplace_items').select('*').order('created_at',{ascending:false}).limit(100);if(data&&data.length)items=data.map(x=>({id:x.id,seller_id:x.seller_id,title:x.title,price:x.price_etb,loc:x.location,desc:x.description,photo:x.photo,sold:x.sold,createdAt:x.created_at}));}catch(e){}}
  if(q)items=items.filter(x=>((x.title+' '+x.desc+' '+x.loc).toLowerCase().includes(q)));
  if(!items.length){host.innerHTML='<div class="empty-state"><strong>No items found</strong>List the first item above.</div>';return;}
  host.innerHTML=items.map(x=>{const own=state.user&&x.seller_id===state.user.id;const seller=profileOf(x.seller_id);return `<article class="market-card card"><div class="market-head">${avatarMarkup(seller)}<div class="market-copy"><strong>${escapeHtml(x.title)}</strong><span class="author-handle">${escapeHtml(x.loc||'Addis Ababa')} · ${escapeHtml(seller.display_name||seller.username||'seller')}</span></div><strong class="market-price">${Number(x.price||0).toLocaleString('en-US')} ETB</strong></div>${x.photo?`<button type="button" class="market-photo" data-action="open-photo"><img src="${escapeHtml(x.photo)}" alt="${escapeHtml(x.title)}"></button>`:''}<p class="muted small">${escapeHtml(x.desc||'')}</p><div class="market-actions">${x.sold?'<span class="market-sold">SOLD</span>':own?'<button type="button" class="button button-secondary" data-action="market-sold" data-id="'+escapeHtml(x.id)+'">Mark sold</button>':'<button type="button" class="button button-primary" data-action="market-buy" data-id="'+escapeHtml(x.seller_id)+'" data-title="'+escapeHtml(x.title)+'">Message seller</button>'}${own?'<button type="button" class="text-button warn" data-action="market-delete" data-id="'+escapeHtml(x.id)+'">Delete</button>':''}</div></article>`;}).join('');
  observeMediaViews(host.querySelector('.post-list'));
}
function eventKey(){return 'ethiogram_events_'+(state.user?state.user.id:'guest');}
function loadEvents(){try{return JSON.parse(localStorage.getItem(eventKey())||'[]');}catch(e){return [];}}
function saveEvents(list){try{localStorage.setItem(eventKey(),JSON.stringify(list));}catch(e){}
  try{if(live&&supabase){(async()=>{try{await supabase.from('events').delete().eq('host_id',state.user.id);if(list.length)await supabase.from('events').insert(list.map(x=>({id:x.id,host_id:x.host_id,title:x.title,when:x.when,location:x.loc,rsvps:x.rsvps,created_at:x.createdAt})));}catch(e){}})();}}catch(e){}}
async function renderEvents(){
  const host=$('#event-list');if(!host)return;
  if(!signed()){host.innerHTML='<div class="empty-state"><strong>Sign in to see Events</strong>Create or RSVP to community events.</div>';return;}
  let events=loadEvents();
  if(live){try{const {data}=await supabase.from('events').select('*').order('when',{ascending:true}).limit(100);if(data&&data.length)events=data.map(x=>({id:x.id,host_id:x.host_id,title:x.title,when:x.when,loc:x.location,rsvps:x.rsvps||{},createdAt:x.created_at}));}catch(e){}}
  if(!events.length){host.innerHTML='<div class="empty-state"><strong>No events yet</strong>Create the first event above.</div>';return;}
  host.innerHTML=events.map(ev=>{const myRsvp=ev.rsvps&&ev.rsvps[state.user.id]||'';const going=Object.values(ev.rsvps||{}).filter(v=>v==='going').length;const interested=Object.values(ev.rsvps||{}).filter(v=>v==='interested').length;return `<article class="event-card card"><div class="event-head"><div class="event-copy"><strong>${escapeHtml(ev.title)}</strong><span class="author-handle">${escapeHtml(ev.when?new Date(ev.when).toLocaleString():'')} · ${escapeHtml(ev.loc||'Location TBA')}</span></div><span class="event-count">${going} going · ${interested} interested</span></div><div class="event-actions"><button type="button" class="button ${myRsvp==='going'?'button-primary':'button-secondary'}" data-action="event-rsvp" data-id="${escapeHtml(ev.id)}" data-r="going">Going</button><button type="button" class="button ${myRsvp==='interested'?'button-primary':'button-secondary'}" data-action="event-rsvp" data-id="${escapeHtml(ev.id)}" data-r="interested">Interested</button>${ev.host_id===state.user.id?'<button type="button" class="text-button warn" data-action="event-delete" data-id="'+escapeHtml(ev.id)+'">Delete</button>':''}</div></article>`;}).join('');
}
let liveStream=null, livePostId=null, liveTitle='', liveStartedAt=0;
/* v79 Live room (live room): fullscreen host + up to 8 co-host guests = 9 total (TikTok-like host control).
   Star topology: each guest connects to the host by WebRTC (same TURN/STUN as calls); guests see the host,
   the host grid shows every guest. Audience: live comments (Realtime broadcast + saved to the post's real
   comments), hearts, presence viewer count, Apply to join. Public 1-to-many playable broadcast for unlimited
   viewers needs an SFU (LiveKit/Stream) — honest, NOT faked here; guests on stage use this same WebRTC room. */
const LIVE_MAX_TOTAL=9, LIVE_MAX_GUESTS=8;
let liveRoom=null; // {postId,hostId,role,channel,guests:Map,pending:Map,comments:[],pinnedId,focusedId,localStream,pcs:Map,mutedSelf,videoSelf,ended,invited}
function liveIceConfig(){ return {iceServers:[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'},{urls:'turn:openrelay.metered.ca:80',username:'openrelay',credential:'openrelay'},{urls:'turns:openrelay.metered.ca:443',username:'openrelay',credential:'openrelay'}],iceTransportPolicy:applyRelayModeToConfig(),bundlePolicy:'max-bundle',rtcpMuxPolicy:'require'}; }
function liveName(id){ try{ const p=profileOf(id); return p.display_name||p.username||'Member'; }catch(e){ return 'Member'; } }
function liveGuestCount(){ if(!liveRoom) return 0; let n=0; for(const g of liveRoom.guests.values()){ if(g.status==='joined') n++; } return n; }
function liveRoomIsOpen(){ return Boolean(liveRoom && !liveRoom.ended); }
function liveCanHostControl(){ if(!liveRoom) return false; if(liveRoom.role==='host') return true; const me=liveRoom.guests.get(state.user.id); return Boolean(me && me.cohost); }
function liveBroadcast(event, payload){ try{ if(!liveRoom||!liveRoom.channel||!navigator.onLine) return Promise.resolve(false); return liveRoom.channel.send({type:'broadcast',event, payload:{from:state.user.id, at:Date.now(), ...(payload||{})}}).then(r=>r==='ok').catch(()=>false); }catch(e){ return Promise.resolve(false); } }
function liveNowEnded(postId){ const p=(state.posts||[]).find(x=>x.id===postId); return Boolean(p && String(p.body||'').includes('__END__')); }
function liveOpenRoomUI(){ const el=$('#live-room'); if(!el) return false; el.hidden=false; document.body.classList.add('live-room-open'); try{ pushRouteSnapshot({ethiogramLiveRoom:true, livePostId:liveRoom?liveRoom.postId:livePostId}); }catch(e){} return true; }
function liveCloseRoomUI(){ const el=$('#live-room'); if(el) el.hidden=true; document.body.classList.remove('live-room-open'); const pv=$('#live-room-panel'); if(pv) pv.hidden=true; const sv=$('#live-room-invite-sheet'); if(sv) sv.hidden=true; }
function liveBack(){ if(liveRoom && document.body.classList.contains('live-room-open')){ try{ if(history.state && history.state.ethiogramLiveRoom){ history.back(); return; } }catch(e){} leaveLiveRoom(true); return; } }
function renderLiveRoom(){
  if(!liveRoom) return;
  const R=liveRoom;
  const title=$('#live-room-title'); if(title) title.textContent=R.title||'Live';
  const hostEl=$('#live-room-host'); if(hostEl) hostEl.textContent=(R.role==='host'?'You are live':(liveName(R.hostId)+' is live'))+' · '+R.role;
  const endBtn=$('#live-room-end'); if(endBtn) endBtn.hidden=(R.role!=='host');
  const leaveBtn=$('#live-room-leave'); if(leaveBtn) leaveBtn.hidden=(R.role==='host');
  const panelBtn=$('#live-btn-panel'); if(panelBtn) panelBtn.hidden=!(R.role==='host');
  const mainName=$('#live-room-main-name'); if(mainName) mainName.textContent=liveName(R.focusedId||R.pinnedId||R.hostId);
  const mainNote=$('#live-room-main-note');
  if(mainNote){
    if(R.role==='host') mainNote.textContent=R.pinnedId?('Pinned: '+liveName(R.pinnedId)):'You are live — guests and audience are in this room';
    else if(R.role==='guest') mainNote.textContent='You are on stage — host control panel is host-only';
    else mainNote.textContent='You are watching live. Comments are live. Apply to join to appear on camera.';
  }
  const av=$('#live-room-avatar'); if(av){ const init=liveName(R.hostId).slice(0,2).toUpperCase(); const ini=$('#live-room-initials'); if(ini) ini.textContent=init; }
  const applyBanner=$('#live-room-apply-banner');
  if(applyBanner){ const applyText=$('#live-room-apply-text'); const already=Boolean(R.guests.get(state.user.id)); applyBanner.hidden=!(R.role==='audience'&&!already); if(applyText) applyText.textContent= already?'':'Want to join on stage?'; }
  renderLiveGrid(); renderLiveComments(); renderLivePanel();
  const hv=$('#live-room-host-video');
  if(hv && R.localStream){ hv.srcObject=R.localStream; hv.hidden=false; try{ hv.play().catch(()=>{}); }catch(e){} const avd=$('#live-room-avatar'); if(avd) avd.style.visibility='hidden'; }
  else if(hv){ hv.hidden=true; const avd=$('#live-room-avatar'); if(avd) avd.style.visibility='visible'; }
}
function renderLiveGrid(){
  const grid=$('#live-room-grid'); if(!grid||!liveRoom) return;
  const tiles=[];
  const hostSelf=(liveRoom.role==='host');
  // Host tile: host local video is in main; show guest tiles (joined/requesting/invited)
  const guestIds=[...liveRoom.guests.keys()];
  const showGrid=guestIds.length>0;
  grid.hidden=!showGrid;
  if(!showGrid){ grid.innerHTML=''; return; }
  grid.innerHTML=guestIds.map(id=>{
    const g=liveRoom.guests.get(id);
    const pinned=liveRoom.pinnedId===id;
    const name=escapeHtml(liveName(id));
    const stateTxt=g.status==='joined'?((g.muted?'Muted · ':'')+'On stage'+(g.cohost?' · Co-host':'')):(g.status==='requesting'?'Requested':(g.status==='invited'?'Invited':''));
    const hasVideo=Boolean(g.stream && g.stream.getVideoTracks().some(tr=>tr.readyState==='live'&&tr.muted===false));
    return `<div class="live-tile${pinned?' pinned':''}" data-action="live-focus" data-id="${escapeHtml(id)}" role="button" tabindex="0" aria-label="Spotlight ${name}"><video data-live-tile-video="${escapeHtml(id)}" autoplay playsinline muted ${hasVideo?'':'hidden'}></video><span class="live-tile-avatar">${escapeHtml(liveName(id).slice(0,2).toUpperCase())}</span><span class="live-tile-name">${name} · ${stateTxt}${pinned?' · 📌':''}</span></div>`;
  }).join('');
  for(const id of guestIds){
    const g=liveRoom.guests.get(id);
    const v=grid.querySelector(`[data-live-tile-video="${CSS.escape(id)}"]`);
    if(v && g.stream){ v.srcObject=g.stream; const hasV=g.stream.getVideoTracks().some(tr=>tr.readyState==='live'&&tr.muted===false); v.hidden=!hasV; if(hasV) v.play().catch(()=>{}); const av=v.parentElement.querySelector('.live-tile-avatar'); if(av) av.style.display=hasV?'none':'flex'; }
  }
}
function renderLiveComments(){
  const host=$('#live-room-comments'); if(!host||!liveRoom) return;
  const last=liveRoom.comments.slice(-40);
  host.innerHTML=last.map(c=>`<div class="live-room-comment" data-cid="${escapeHtml(c.id||'')}"><b>${escapeHtml(c.name||liveName(c.from))}:</b> ${escapeHtml(c.text||'')}${liveCanHostControl()&&c.from!==state.user.id?` <button type="button" class="text-button" data-action="live-comment-delete" data-id="${escapeHtml(c.id||'')}">✕</button>`:''}</div>`).join('');
  try{ host.scrollTop=host.scrollHeight; }catch(e){}
}
function renderLivePanel(){
  if(!liveRoom) return;
  const pend=$('#live-room-pending');
  if(pend){
    const reqs=[...liveRoom.pending.values()];
    pend.innerHTML=reqs.length?`<strong>Join requests (${reqs.length})</strong>`+reqs.map(r=>`<div class="live-room-guest-row"><span class="live-room-guest-info"><b>${escapeHtml(r.name||liveName(r.from))}</b> wants to join</span><button type="button" data-action="live-approve" data-id="${escapeHtml(r.from)}">Approve</button><button type="button" class="ghost" data-action="live-deny" data-id="${escapeHtml(r.from)}">Deny</button></div>`).join(''):'<span class="muted small">No join requests yet.</span>';
  }
  const guests=$('#live-room-guests');
  if(guests){
    const rows=[...liveRoom.guests.entries()].filter(([,g])=>g.status==='joined'||g.status==='invited');
    guests.innerHTML=rows.length?`<strong>On stage (${rows.length}/8 guests, 9 max)</strong>`+rows.map(([id,g])=>`<div class="live-room-guest-row"><span class="live-room-guest-info"><b>${escapeHtml(liveName(id))}</b> ${g.cohost?'· Co-host':''} ${g.muted?'· Mic off':''} ${g.camOff?'· Camera off':''}</span><button type="button" class="ghost" data-action="live-g-mute" data-id="${escapeHtml(id)}">${g.muted?'Unmute mic':'Mute mic'}</button><button type="button" class="ghost" data-action="live-g-cam" data-id="${escapeHtml(id)}">${g.camOff?'Camera on':'Camera off'}</button><button type="button" class="ghost" data-action="live-g-pin" data-id="${escapeHtml(id)}">${liveRoom.pinnedId===id?'Unpin':'Pin'}</button><button type="button" class="ghost" data-action="live-g-cohost" data-id="${escapeHtml(id)}">${g.cohost?'Demote':'Promote co-host'}</button><button type="button" class="danger" data-action="live-g-kick" data-id="${escapeHtml(id)}">Remove</button></div>`).join(''):'<span class="muted small">No guests on stage yet. Invite or approve a request.</span>';
  }
}
function renderLiveInviteList(){
  const host=$('#live-room-invite-list'); if(!host||!liveRoom) return;
  const people=[...state.profiles.values()].filter(p=>p.id!==state.user.id&&!liveRoom.guests.has(p.id)).slice(0,30);
  host.innerHTML=people.length?people.map(p=>`<button type="button" data-action="live-invite-pick" data-id="${escapeHtml(p.id)}">${escapeHtml(p.display_name||p.username||'Member')} <span class="muted small">@${escapeHtml(p.username||'member')}</span></button>`).join(''):'<span class="muted small">No other members found. Use Copy live link so a guest can open this live and apply.</span>';
}
function liveCountViewers(){
  try{ if(!liveRoom||!liveRoom.channel) return 0; const st=liveRoom.channel.presenceState?liveRoom.channel.presenceState():{}; return Object.keys(st||{}).length; }catch(e){ return 0; }
}
function liveUpdateViewers(){ const el=$('#live-room-viewers'); if(el&&liveRoom) el.textContent=liveCountViewers()+' watching'; }
async function liveJoinChannel(postId){
  if(!live||!state.user||!navigator.onLine||!window.supabase) return false;
  liveLeaveChannel();
  const key='live:'+postId;
  const channel=supabase.channel('ethiogram:'+key,{config:{private:true,presence:{key:state.user.id}}});
  liveRoom.channel=channel; liveRoom.channelKey=key;
  channel.on('presence',{event:'sync'},()=>liveUpdateViewers());
  channel.on('broadcast',{event:'live-comment'},({payload})=>{ if(!payload||payload.from===state.user.id) return; liveRoom.comments.push({id:payload.cid||('c'+payload.at),from:payload.from,name:payload.name,text:payload.text,at:payload.at}); renderLiveComments(); });
  channel.on('broadcast',{event:'live-heart'},({payload})=>{ if(!payload) return; liveHeartBurst(); });
  channel.on('broadcast',{event:'live-request'},({payload})=>{ if(!payload||payload.from===state.user.id||liveRoom.role!=='host') return; if(liveGuestCount()>=LIVE_MAX_GUESTS){return;} liveRoom.pending.set(payload.from,{from:payload.from,name:payload.name}); renderLivePanel(); notice((payload.name||liveName(payload.from))+' applied to join your live.','success'); });
  channel.on('broadcast',{event:'live-guest-approve'},({payload})=>{ if(!payload||payload.to!==state.user.id||liveRoom.role!=='audience') return; liveRoom.guests.set(state.user.id,{status:'invited',muted:false,cohost:false}); const b=$('#live-room-invite-banner'); if(b){ b.hidden=false; } notice('The host approved you. Tap Join as guest.','success'); renderLiveRoom(); });
  channel.on('broadcast',{event:'live-guest-deny'},({payload})=>{ if(!payload||payload.to!==state.user.id) return; notice('Your join request was declined. You can keep watching.','error'); });
  channel.on('broadcast',{event:'live-guest-ready'},({payload})=>{ if(!payload||liveRoom.role!=='host') return; createHostPcForGuest(payload.from).catch(e=>notice('Guest video could not connect: '+(e.message||e.name||'failed'),'error')); });
  channel.on('broadcast',{event:'live-offer'},({payload})=>{ if(!payload||payload.to!==state.user.id||liveRoom.role!=='guest') return; handleLiveGuestOffer(payload).catch(()=>{}); });
  channel.on('broadcast',{event:'live-answer'},({payload})=>{ if(!payload||payload.to!==state.user.id||liveRoom.role!=='host') return; const pc=liveRoom.pcs.get(payload.from); if(pc){ pc.setRemoteDescription(payload.sdp).catch(()=>{}); } });
  channel.on('broadcast',{event:'live-candidate'},({payload})=>{ if(!payload||payload.to!==state.user.id) return; const pc=liveRoom.pcs.get(payload.from); if(pc){ pc.addIceCandidate(payload.candidate).catch(()=>{}); } });
  channel.on('broadcast',{event:'live-guest-state'},({payload})=>{ if(!payload) return; const fromHostOrCohost=(payload.from===liveRoom.hostId)||payload.cohost===true; if(!fromHostOrCohost) return; if(payload.id===state.user.id&&liveRoom.role==='guest'){ if(typeof payload.mic==='boolean'){ liveRoom.localStream && liveRoom.localStream.getAudioTracks().forEach(tr=>{tr.enabled=payload.mic;}); liveRoom.guests.get(state.user.id).muted=!payload.mic; renderLiveRoom(); } if(typeof payload.camOff==='boolean'){ liveRoom.localStream && liveRoom.localStream.getVideoTracks().forEach(tr=>{tr.enabled=!payload.camOff;}); liveRoom.guests.get(state.user.id).camOff=payload.camOff; renderLiveRoom(); } if(typeof payload.cohost==='boolean'){ liveRoom.guests.get(state.user.id).cohost=payload.cohost; renderLiveRoom(); } return; } const g=liveRoom.guests.get(payload.id); if(g){ if(typeof payload.mic==='boolean') g.muted=!payload.mic; if(typeof payload.camOff==='boolean') g.camOff=payload.camOff; if(typeof payload.cohost==='boolean') g.cohost=payload.cohost; renderLiveGrid(); renderLivePanel(); } });
  channel.on('broadcast',{event:'live-pin'},({payload})=>{ if(!payload) return; liveRoom.pinnedId=payload.id||null; liveRoom.focusedId=payload.id||null; renderLiveGrid(); renderLiveRoom(); });
  channel.on('broadcast',{event:'live-guest-kick'},({payload})=>{ if(!payload||payload.to!==state.user.id) return; notice('You were removed from the stage by the host. You can keep watching.','error'); liveCloseGuestPc(); if(liveRoom.role==='guest'){ liveRoom.role='audience'; liveRoom.guests.delete(state.user.id); } renderLiveRoom(); });
  channel.on('broadcast',{event:'live-guest-leave'},({payload})=>{ if(!payload) return; liveRoom.guests.delete(payload.from); liveRoom.pending.delete(payload.from); const pc=liveRoom.pcs.get(payload.from); if(pc){ try{pc.close();}catch(e){} liveRoom.pcs.delete(payload.from); } renderLiveGrid(); renderLivePanel(); });
  channel.on('broadcast',{event:'live-ended'},({payload})=>{ if(!payload) return; notice('The live ended.','success'); leaveLiveRoom(false); });
  channel.on('broadcast',{event:'live-comment-delete'},({payload})=>{ if(!payload||!payload.cid) return; liveRoom.comments=liveRoom.comments.filter(c=>String(c.id)!==String(payload.cid)); renderLiveComments(); });
  const ok=await new Promise(resolve=>{ try{ channel.subscribe(async status=>{ if(status==='SUBSCRIBED'){ try{ await channel.track({seen_at:new Date().toISOString()}); }catch(e){} liveUpdateViewers(); resolve(true); } else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){ resolve(false); } }); }catch(e){ resolve(false); } });
  return ok;
}
function liveLeaveChannel(){ try{ if(liveRoom&&liveRoom.channel){ try{ liveRoom.channel.untrack&&liveRoom.channel.untrack(); }catch(e){} try{ supabase.removeChannel(liveRoom.channel); }catch(e){} } }catch(e){} if(liveRoom){ liveRoom.channel=null; liveRoom.channelKey=null; } }
function liveCloseGuestPc(){ try{ if(liveRoom){ for(const [,pc] of liveRoom.pcs){ try{pc.close();}catch(e){} } liveRoom.pcs.clear(); } }catch(e){} }
async function liveEnterAsGuest(){
  if(!liveRoom||liveRoom.role!=='audience') return;
  if(liveGuestCount()>=LIVE_MAX_GUESTS && !(liveRoom.guests.get(state.user.id))){ notice('Stage is full (9). You can keep watching.','error'); return; }
  try{
    liveRoom.localStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:true});
  }catch(e){ notice('Camera/mic could not start: '+(e.name||e.message||'permission denied'),'error'); return; }
  liveRoom.role='guest';
  liveRoom.guests.set(state.user.id,{status:'joined',muted:false,cohost:false,stream:liveRoom.localStream});
  const b=$('#live-room-invite-banner'); if(b) b.hidden=true;
  await liveBroadcast('live-guest-ready',{});
  renderLiveRoom(); notice('You are on stage. The host can see you.','success');
}
async function createHostPcForGuest(guestId){
  if(!liveRoom||liveRoom.role!=='host') return;
  if(guestId===state.user.id) return;
  if(liveGuestCount()>=LIVE_MAX_GUESTS && !(liveRoom.guests.get(guestId)&&liveRoom.guests.get(guestId).status==='joined')){ notice('Stage is full (9). Remove a guest first.','error'); return; }
  let existing=liveRoom.pcs.get(guestId);
  if(existing){ try{ existing.close(); }catch(e){} liveRoom.pcs.delete(guestId); }
  if(!liveRoom.localStream){ notice('Host camera is not ready.','error'); return; }
  const pc=new RTCPeerConnection(liveIceConfig());
  liveRoom.pcs.set(guestId,pc);
  const g=liveRoom.guests.get(guestId)||{status:'joined',muted:false};
  g.stream=new MediaStream(); g.status='joined'; liveRoom.guests.set(guestId,g);
  liveRoom.localStream.getTracks().forEach(tr=>pc.addTrack(tr,liveRoom.localStream));
  pc.onicecandidate=e=>{ if(e.candidate) liveBroadcast('live-candidate',{to:guestId,candidate:e.candidate.toJSON?e.candidate.toJSON():e.candidate}); };
  pc.ontrack=e=>{ for(const tr of (e.streams?.[0]?.getTracks()||[e.track])){ if(!g.stream.getTracks().some(x=>x.id===tr.id)) g.stream.addTrack(tr); } renderLiveGrid(); };
  pc.onconnectionstatechange=()=>{ renderLiveGrid(); };
  const offer=await pc.createOffer(); await pc.setLocalDescription(offer);
  await liveBroadcast('live-offer',{to:guestId,sdp:pc.localDescription.toJSON?pc.localDescription.toJSON():pc.localDescription});
  renderLiveGrid();
}
async function handleLiveGuestOffer(payload){
  if(!liveRoom||liveRoom.role!=='guest') return;
  if(!liveRoom.localStream){ try{ liveRoom.localStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:true}); }catch(e){ return; } }
  let pc=liveRoom.pcs.get(liveRoom.hostId);
  if(!pc){ pc=new RTCPeerConnection(liveIceConfig()); liveRoom.pcs.set(liveRoom.hostId,pc); }
  liveRoom.localStream.getTracks().forEach(tr=>pc.addTrack(tr,liveRoom.localStream));
  pc.onicecandidate=e=>{ if(e.candidate) liveBroadcast('live-candidate',{to:liveRoom.hostId,candidate:e.candidate.toJSON?e.candidate.toJSON():e.candidate}); };
  pc.ontrack=e=>{ const ms=new MediaStream(); for(const tr of (e.streams?.[0]?.getTracks()||[e.track])){ ms.addTrack(tr); } const hv=$('#live-room-host-video'); if(hv){ hv.srcObject=ms; hv.hidden=false; hv.play().catch(()=>{}); const av=$('#live-room-avatar'); if(av) av.style.visibility='hidden'; } };
  await pc.setRemoteDescription(payload.sdp);
  const ans=await pc.createAnswer(); await pc.setLocalDescription(ans);
  await liveBroadcast('live-answer',{to:liveRoom.hostId,sdp:pc.localDescription.toJSON?pc.localDescription.toJSON():pc.localDescription});
}
function liveHeartBurst(){ const box=$('#live-room-hearts'); if(!box) return; const s=document.createElement('span'); s.textContent='♥'; s.style.right=(Math.random()*40)+'px'; box.appendChild(s); setTimeout(()=>{ try{s.remove();}catch(e){} },1700); }
async function sendLiveComment(){
  if(!liveRoom||liveRoom.ended) return;
  const input=$('#live-room-input'); const text=(input.value||'').trim(); if(!text) return;
  input.value='';
  const cid='lc_'+Date.now()+'_'+Math.random().toString(16).slice(2,6);
  const entry={id:cid,from:state.user.id,name:liveName(state.user.id),text,at:Date.now()};
  liveRoom.comments.push(entry); renderLiveComments();
  await liveBroadcast('live-comment',{cid, name:entry.name, text});
  if(live){ try{ const {error}=await supabase.from('comments').insert({post_id:liveRoom.postId,author_id:state.user.id,body:text,parent_comment_id:null}); if(error) notice('Comment shown live, but could not be saved to the post: '+error.message,'error'); }catch(e){} }
}
async function joinLiveRoom(postId){
  if(!guard()) return;
  if(!signed()) return;
  const post=(state.posts||[]).find(p=>p.id===postId);
  if(post && String(post.body||'').includes('__END__')){ notice('This live has ended.','error'); return; }
  if(!live){ notice('Live room needs the backend (offline demo: no live room).','error'); return; }
  if(liveRoom && liveRoomIsOpen()){ /* already in a room */ }
  const hostId=post?post.author_id:null;
  const title=post?String(post.body||'').replace('__LIVE__ ','').split('__END__')[0].trim():'Live';
  const isHost=hostId===state.user.id;
  liveRoom={postId,hostId,role:isHost?'host':'audience',channel:null,channelKey:null,guests:new Map(),pending:new Map(),comments:[],pinnedId:null,focusedId:null,localStream:isHost?liveStream:null,pcs:new Map(),mutedSelf:false,videoSelf:true,ended:false};
  if(post && post._comments){ liveRoom.comments=(post._comments||[]).slice(-40).map(c=>({id:c.id||('c'+c.created_at),from:c.author_id,name:liveName(c.author_id),text:c.body,at:c.created_at?Date.parse(c.created_at):Date.now()})); }
  liveOpenRoomUI(); renderLiveRoom();
  const ok=await liveJoinChannel(postId);
  if(!ok) notice('Live connection is reconnecting… comments may be delayed.','error');
  renderLiveRoom();
}
function leaveLiveRoom(saveVodNote){
  const wasLive=liveRoom;
  if(!wasLive){ liveCloseRoomUI(); return; }
  const role=wasLive.role;
  if(role==='guest'){ liveBroadcast('live-guest-leave',{}); }
  if(role==='host'){ liveBroadcast('live-ended',{}); }
  if(wasLive.localStream){ try{ wasLive.localStream.getTracks().forEach(tr=>tr.stop()); }catch(e){} }
  liveCloseGuestPc();
  liveLeaveChannel();
  if(role==='host'&&livePostId===wasLive.postId){
    // keep stopLive's post-end logic outside; just clear host stream var
    if(liveStream===wasLive.localStream) liveStream=null;
  }
  liveRoom=null;
  liveCloseRoomUI();
  if(role==='host'&&wasLive.postId){ loadData().then(()=>{ try{ renderLive(); }catch(e){} }).catch(()=>{}); }
}
async function renderLive(){
  const host=$('#live-list');if(!host)return;
  if(!signed()){host.innerHTML='<div class="empty-state"><strong>Sign in to go live</strong>Start a live preview and chat.</div>';return;}
  const lives=(state.posts||[]).filter(p=>String(p.body||'').includes('__LIVE__')).slice(0,10);
  host.innerHTML=lives.length?(lives.map(p=>{const v=p._views||0; const ended=String(p.body||'').includes('__END__'); return `<article class="post-card card"><div class="post-head"><div class="author-meta"><span class="author-name">${escapeHtml(profileOf(p.author_id).display_name||'Member')}</span><span class="author-handle">@${escapeHtml(profileOf(p.author_id).username||'member')}</span></div><time class="post-time">${escapeHtml(stamp(p.created_at))}</time></div><p class="post-body">${escapeHtml(String(p.body||'').replace('__LIVE__ ','').split('__END__')[0])}</p><p class="muted small">${ended?'Ended · VOD note saved above.':'LIVE now · comments open · '+v+' unique viewers'}</p>${ended?'':`<button type="button" class="button button-primary" data-action="live-watch" data-id="${escapeHtml(p.id)}">Watch live</button>`}</article>`;}).join('')):'<div class="empty-state"><strong>No live sessions yet</strong>Start the camera above to create your first live post.</div>';
}
async function startLive(){
  if(!guard())return;
  liveTitle=($('#live-title')?.value||'').trim();if(!liveTitle){notice('Give your live a title first.','error');return;}
  try{liveStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:true});const v=$('#live-video');v.srcObject=liveStream;$('#live-preview-wrap').hidden=false;$('#live-idle').hidden=true;}catch(e){notice('Camera/mic could not start: '+(e.name||e.message||'permission denied'),'error');return;}
  liveStartedAt=Date.now();
  const body='__LIVE__ '+liveTitle;
  if(live){try{const {data,error}=await supabase.from('posts').insert({author_id:state.user.id,body,media_path:null,media_type:null}).select().single();if(error)throw error;livePostId=data.id;}catch(e){notice('Live post could not be created: '+e.message,'error');stopLive(false);return;}}
  else{notice('Live preview started (demo mode). In the real app this creates a live post.');}
  $('#live-end').hidden=false;$('#live-start').hidden=true;$('#live-start').textContent='On air…';
  renderLive();notice('You are live. Viewers can comment on the post.','success');
  if(live&&livePostId){ liveRoom={postId:livePostId,hostId:state.user.id,role:'host',channel:null,channelKey:null,guests:new Map(),pending:new Map(),comments:[],pinnedId:null,focusedId:null,localStream:liveStream,pcs:new Map(),mutedSelf:false,videoSelf:true,ended:false}; liveOpenRoomUI(); renderLiveRoom(); await liveJoinChannel(livePostId); renderLiveRoom(); }
}
async function stopLive(saveVod=true){
  const wasHostRoom=Boolean(liveRoom&&liveRoom.role==='host');
  if(wasHostRoom){ liveBroadcast('live-ended',{}); }
  if(liveStream){liveStream.getTracks().forEach(t=>t.stop());liveStream=null;}
  const v=$('#live-video');if(v)v.srcObject=null;
  $('#live-preview-wrap').hidden=true;$('#live-idle').hidden=false;$('#live-end').hidden=true;$('#live-start').hidden=false;$('#live-start').textContent='Start camera';
  const mins=liveStartedAt?Math.max(1,Math.round((Date.now()-liveStartedAt)/60000)):0;
  if(live&&livePostId&&saveVod){try{await supabase.from('posts').update({body:'__LIVE__ '+liveTitle+' __END__ (Live ended after '+mins+' min. Replay lives in this post.)'}).eq('id',livePostId);}catch(e){}}
  if(wasHostRoom){ liveCloseGuestPc(); liveLeaveChannel(); liveRoom=null; liveCloseRoomUI(); }
  livePostId=null;liveStartedAt=0;
  await loadData();renderLive();notice(saveVod?'Live ended. VOD note saved to the post.':'Live stopped.','success');
}
/* Offline outbox */
function outboxKey(){return 'ethiogram_outbox_'+(state.user?state.user.id:'guest');}
function loadOutbox(){try{return JSON.parse(localStorage.getItem(outboxKey())||'[]');}catch(e){return [];}}
function saveOutbox(list){try{localStorage.setItem(outboxKey(),JSON.stringify(list));}catch(e){}syncOfflineNote();}
function syncOfflineNote(){const note=$('#offline-queue-note');if(!note)return;const n=loadOutbox().length;if(!navigator.onLine||n){note.hidden=false;note.textContent=!navigator.onLine?'Offline — posts will queue and send when you reconnect.':(n?n+' queued post'+(n===1?'':'s')+' will send when online.':'');}else note.hidden=true;}
async function flushOutbox(){const list=loadOutbox();if(!list.length||!navigator.onLine||!live||!state.user)return;const remaining=[];for(const item of list){try{const {error}=await supabase.from('posts').insert({author_id:state.user.id,body:item.body,media_path:null,media_type:null});if(error)remaining.push(item);}catch(e){remaining.push(item);}}saveOutbox(remaining);if(remaining.length<list.length){notice('Queued posts sent.','success');await loadData();}syncOfflineNote();}
window.addEventListener('online',()=>{syncOfflineNote();flushOutbox();});
window.addEventListener('offline',syncOfflineNote);
/* Group voice notes */
let gvRec=null, gvStream=null, gvChunks=null, gvStart=0, gvTimer=null;
async function startGroupVoice(groupId){
  if(!guard())return;
  try{gvStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}catch(e){notice('Microphone could not start: '+(e.name||e.message||'denied'),'error');return;}
  gvChunks=[];gvStart=Date.now();
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(m=>{try{return MediaRecorder.isTypeSupported(m);}catch(e){return false;}})||'';
  gvRec=new MediaRecorder(gvStream,mime?{mimeType:mime}:undefined);
  gvRec.ondataavailable=(e)=>{if(e.data&&e.data.size)gvChunks.push(e.data);};
  gvRec.onstop=async()=>{gvStream.getTracks().forEach(t=>t.stop());gvStream=null;const dur=Math.max(1,Math.round((Date.now()-gvStart)/1000));const blob=new Blob(gvChunks,{type:gvRec.mimeType||'audio/webm'});
    let url=URL.createObjectURL(blob);
    if(live){try{const path=await uploadPublicMedia(new File([blob],'note.webm',{type:blob.type}),'voice');url=publicMediaUrl(path);}catch(e){url=URL.createObjectURL(blob);}}
    const groups=loadGroups(state.user.id);const g=groups.find(x=>x.id===groupId);if(!g)return;
    g.posts.push({id:'gv_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),author_id:state.user.id,body:'🎙 Voice note ('+dur+'s)',voiceUrl:url,voiceDur:dur,created_at:new Date().toISOString()});
    saveGroups(state.user.id,groups);notice('Voice note sent to group.','success');renderGroupDetail();
  };
  gvRec.start();notice('Recording… tap again to send.','success');
  const btn=$('#group-voice-btn');if(btn)btn.textContent='● Sending… tap to stop';
  gvTimer=setTimeout(()=>{if(gvRec&&gvRec.state==='recording'){try{gvRec.stop();}catch(e){}}},60000);
}
async function stopGroupVoice(){if(gvRec&&gvRec.state==='recording'){clearTimeout(gvTimer);try{gvRec.stop();}catch(e){}}}
/* end full2 block */

function mediaMarkup(post){ if(!post?.media_path||!live)return ''; const url=publicMediaUrl(post.media_path); if(post.media_type==='video'){const mime=post.media_path.toLowerCase().endsWith('.webm')?'video/webm':'video/mp4';return `<video class="post-media" controls preload="metadata" playsinline aria-label="Video post"><source src="${escapeHtml(url)}" type="${mime}"></video>`;} return `<button class="photo-open" type="button" data-action="open-photo" aria-label="Open photo in full-screen viewer"><img class="post-media" src="${escapeHtml(url)}" alt="Photo shared in post" loading="lazy" decoding="async"></button>`; }
function clampPhotoPan(){const stage=$('#photo-stage'),img=$('#photo-viewer-image');if(!stage||!img)return;const maxX=Math.max(0,(img.offsetWidth*state.photoZoom-stage.clientWidth)/2),maxY=Math.max(0,(img.offsetHeight*state.photoZoom-stage.clientHeight)/2);state.photoPanX=Math.max(-maxX,Math.min(maxX,state.photoPanX));state.photoPanY=Math.max(-maxY,Math.min(maxY,state.photoPanY));if(state.photoZoom<=1){state.photoPanX=0;state.photoPanY=0;}}
function applyPhotoTransform(){const img=$('#photo-viewer-image');if(!img)return;clampPhotoPan();img.style.transform=`translate3d(${state.photoPanX}px,${state.photoPanY}px,0) scale(${state.photoZoom})`;}
function setPhotoZoom(value){state.photoZoom=Math.max(1,Math.min(4,Math.round(value*100)/100));applyPhotoTransform();}
function routeSnapshot(extra={}){return {ethiogramAppRoute:true,screen:state.screen,profileTargetId:state.profileTargetId,profileReturnScreen:state.profileReturnScreen,dmPeerId:state.screen==='messages'?state.dmPeerId:null,messagesReturnScreen:state.messagesReturnScreen||'feed',settingsReturnScreen:state.settingsReturnScreen||'feed',...extra};}
function pushRouteSnapshot(extra={}){try{history.pushState(routeSnapshot(extra),'',location.href);}catch(error){console.warn('Could not save in-app navigation state:',error);}}
function closePhotoViewer(){const dialog=$('#photo-viewer');if(!dialog?.open)return;if(history.state?.ethiogramPhotoViewer){history.back();return;}dialog.close();}
function syncRouteFromHistory(event){
  try{ if(document.body.classList.contains('menu-open')){ closeMenu(); return; } }catch(e){}
  const route = event.state;
  if(route?.ethiogramAppRoute){
    const nextPeer = route.dmPeerId||null;
    if(state.dmPeerId && state.dmPeerId!==nextPeer) stopConversationLive(true);
    state.screen = route.screen||'feed';
    state.profileTargetId = route.profileTargetId||null;
    state.profileReturnScreen = route.profileReturnScreen||'discover';
    state.messagesReturnScreen = route.messagesReturnScreen||state.messagesReturnScreen||'feed';
    state.settingsReturnScreen = route.settingsReturnScreen||state.settingsReturnScreen||'feed';
    state.dmPeerId = nextPeer;
    nav(state.screen,{fromHistory:true});
    const dialog = $('#photo-viewer');
    if(route.ethiogramPhotoViewer){ if(!dialog.open) dialog.showModal(); } else if(dialog.open) dialog.close();
    if(route.ethiogramLiveRoom && route.livePostId){ joinLiveRoom(route.livePostId); }
    else if(liveRoomIsOpen()){ leaveLiveRoom(false); }
    else if(route.ethiogramCommentsPanel && route.commentsPostId){ openCommentsPanel(route.commentsPostId,{fromHistory:true}); }
    else if(state.commentsPanelOpen){ closeCommentsPanel({fromHistory:true}); }
    return;
  }
  state.profileTargetId = null; state.dmPeerId = null;
  stopConversationLive(true);
  if($('#photo-viewer')?.open) $('#photo-viewer').close();
  if(liveRoomIsOpen()) leaveLiveRoom(false);
  if(state.commentsPanelOpen) closeCommentsPanel({fromHistory:true});
  nav(state.screen==='messages'?(state.messagesReturnScreen||'feed'):'feed',{fromHistory:true});
}
function openPhotoViewer(img,trigger){ const dialog=$('#photo-viewer'),viewer=$('#photo-viewer-image');if(!dialog||!img)return;state.photoReturnFocus=trigger;viewer.onload=applyPhotoTransform;viewer.src=img.currentSrc||img.src;viewer.alt=img.alt||'Expanded post photo';state.photoZoom=1;state.photoPanX=0;state.photoPanY=0;applyPhotoTransform();pushRouteSnapshot({ethiogramPhotoViewer:true});dialog.showModal();$('#photo-viewer-close').focus(); }
async function uploadPublicMedia(file,kind){ if(!live||!state.user)throw new Error('Sign in to upload media.'); const type=file.type; const isImage=type.startsWith('image/'), isVideo=type.startsWith('video/'); if(kind==='avatar'&&(!isImage||!MEDIA_EXT[type]))throw new Error('Choose a JPG, PNG, WebP or GIF image.'); if(kind==='post'&&(!MEDIA_EXT[type]||(!isImage&&!isVideo)))throw new Error('Choose a supported image or video file.'); const limit=isVideo?VIDEO_MAX:IMAGE_MAX;if(file.size>limit)throw new Error(`That file is too large. Maximum is ${isVideo?'50 MB':'20 MB'}.`); const path=`${state.user.id}/${uid()}.${MEDIA_EXT[type]}`; const {error}=await supabase.storage.from(MEDIA_BUCKET).upload(path,file,{contentType:type,upsert:false,cacheControl:'3600'});if(error)throw error;return path; }
function previewFile(file,host,kind){ if(kind==='avatar'&&state.avatarPreviewUrl)URL.revokeObjectURL(state.avatarPreviewUrl);if(kind==='post'&&state.postPreviewUrl)URL.revokeObjectURL(state.postPreviewUrl);const url=URL.createObjectURL(file);if(kind==='avatar')state.avatarPreviewUrl=url;else state.postPreviewUrl=url;host.innerHTML=file.type.startsWith('video/')?`<video controls muted playsinline src="${url}"></video>`:`<img src="${url}" alt="Selected media preview">`;if(kind==='post')$('#post-media-preview').hidden=false; }
async function removeOwnedMedia(path){ if(live&&path&&path.startsWith(`${state.user?.id}/`)){const {error}=await supabase.storage.from(MEDIA_BUCKET).remove([path]);if(error)console.warn('Media cleanup failed',error.message);} }
function profileOf(id){ return state.profiles.get(id) || (state.demo.profile?.id===id ? state.demo.profile : {id,display_name:'Community member',username:'member'}); }
function signed(){ return Boolean(state.user); }
function guard(){ if(!signed()){ notice('Sign in or create an account to do that.'); $('#auth-dialog').showModal(); return false; } return true; }
function currentRole(){ return String(state.profile?.role||state.user?.app_metadata?.role||'').toLowerCase(); }
function currentModerator(){ return ['moderator','admin','owner'].includes(currentRole()); }
function currentOwner(){ return ['admin','owner'].includes(currentRole()); }
function roleLabel(role){ const r=String(role||currentRole()||'user').toLowerCase(); return r==='owner'?'Owner':r==='admin'?'Admin':r==='moderator'?'Moderator':'Member'; }
function staffLabel(){ return currentRole()==='owner' ? 'Owner' : 'Admin'; }
function setConnection(){ const p=$('#connection-pill'); p.textContent=live ? (navigator.onLine?'Backend connected':'Offline') : 'Local demo only'; p.classList.toggle('offline', !navigator.onLine || !live); }

async function init(){
  showAppLoader();
  setConnection(); try{ if(new URLSearchParams(location.search).has('nosw')){ resetStuckShell(); } }catch(e){} window.addEventListener('online',setConnection); window.addEventListener('offline',setConnection);
  window.__ethiogramBooted=true;
  // v53 STUCK FIX: paint the shell and the sign-in panel FIRST so a slow/hung
  // Supabase restore can never leave the app on a blank loader. Session restore
  // below runs in the background with hard timeouts.
  try{ bind(); applyAppearance(); renderAuth(); renderAll(); startBadgeRefresh(); hideAppLoader(); }catch(e){ console.error('Ethiogram early paint failed:',e); }
  if(!recoveryRoute){ try{ const d=$('#auth-dialog'); if(d&&!state.user&&!d.open) d.showModal(); }catch(e){} }
  try{ await __sdkReady; }catch(e){}
  if(live&&supabase){
    // Subscribe before awaiting getSession(): Supabase can emit PASSWORD_RECOVERY while it
    // consumes the email callback URL. Missing that event can leave updateUser without the
    // short-lived recovery session even though the reset page itself loaded.
    supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='TOKEN_REFRESHED'){try{if(session&&session.user)state.user=session.user;}catch(e){}return;}
      if(event==='PASSWORD_RECOVERY'){
        state.recoverySessionReady=true;
        setRecoveryMarker(true);
      }else if(event==='SIGNED_OUT'){
        state.recoverySessionReady=false;
        setRecoveryMarker(false);
      }else if(event==='INITIAL_SESSION' && recoveryRoute && hasRecoveryMarker() && session?.user){
        state.recoverySessionReady=true;
      }
      queueMicrotask(()=>setSession(session).catch(err=>{
        console.error('Ethiogram session restore failed:',err);
        notice('Could not restore your sign-in session. Check your connection and try signing in again.','error');
      }));
    });
    try{
      const {data:{session},error}=await withTimeout(supabase.auth.getSession(),8000,'Sign-in restore');
      if(error)throw error;
      if(recoveryRoute && session?.user && (hasRecoveryMarker() || recoveryCallbackPresent)) {
        state.recoverySessionReady=true;
        setRecoveryMarker(true);
      }
      await withTimeout(setSession(session),12000,'Sign-in restore');
    }catch(err){
      console.error('Ethiogram session initialization failed:',err);
      await setSession(null);
      notice('Could not restore your sign-in session. Check your connection and try signing in again.','error');
    }
  }else { state.user=state.demo.profile?{id:state.demo.profile.id,email:'demo@local.invalid',app_metadata:{}}:null; state.profile=state.demo.profile; await loadData(); }
  try{history.replaceState(routeSnapshot(),' ',location.href);}catch{}
  window.addEventListener('popstate',syncRouteFromHistory);
  renderAuth(); renderAll(); refreshBadgeCounts(); hideAppLoader();
  if(recoveryRoute){
    if(state.user && state.recoverySessionReady) $('#password-reset-dialog').showModal();
    else {
      $('#auth-dialog').showModal();
      authFeedback('This reset link did not open an active recovery session. Open the newest link from your email in this browser, then keep the page open while choosing a new password.');
    }
  }
  if(!recoveryRoute&&!state.user) $('#auth-dialog').showModal();
  // v77: guaranteed sign-in even if Supabase hangs — force show after 5s
  try{setTimeout(()=>{try{if(!recoveryRoute&&!state.user){const d=$('#auth-dialog');if(d&&!d.open)d.showModal();}}catch(e){}},5000);}catch(e){}

  if('serviceWorker' in navigator && location.protocol!=='file:' && !new URLSearchParams(location.search).has('nosw')){ navigator.serviceWorker.register('./sw.js?v=78',{updateViaCache:'none'}).then(function(reg){ try{ reg.update(); }catch(e){} if(reg.waiting){ reg.waiting.postMessage({type:'SKIP_WAITING'}); } reg.addEventListener('updatefound',function(){ var w=reg.installing; if(w){ w.addEventListener('statechange',function(){ if(w.state==='installed'&&navigator.serviceWorker.controller&&!sessionStorage.getItem('ethiogram-v78-reloaded')){ sessionStorage.setItem('ethiogram-v78-reloaded','1'); location.reload(); } }); } }); }).catch(function(err){ console.warn('Service worker register failed (non-blocking):',err); }); /* v53: no reload on controllerchange — the old unconditional reload could loop on first run after Clear data */ }
}
async function setSession(session){ const nextUser=session?.user||null; try{if(callIsActive()){ if(nextUser&&state.user&&nextUser.id===state.user.id){state.user=nextUser;return;} if(!nextUser){window.__pendingSignOutDuringCall=true;try{showCallPanel(state.callState==='connected'?'Connected':'Connecting\u2026','Your sign-in expired \u2014 call continues. Tap More if you need anything.');}catch(e){}return;} if(nextUser&&state.user&&nextUser.id!==state.user.id){window.__pendingSignOutDuringCall=true;return;} }}catch(e){} if(state.user?.id!==nextUser?.id){stopConversationLive(false);discardVoiceRecording();for(const url of state.voiceObjectUrls.values())URL.revokeObjectURL(url);state.voiceObjectUrls.clear();state.notifications=[];state.dmReadAt.clear();state.notificationCount=null;state.unreadDmCount=null;} state.user=nextUser; state.profile=null; if(state.user){ await withTimeout(loadProfile(),8000,'Profile load').catch(e=>console.warn('Profile load timed out:',e&&e.message?e.message:e)); } else { state.profiles.clear();state.following.clear();state.blocked.clear();state.blockedBy.clear();state.dmRows=[]; } await withTimeout(loadData(),12000,'Data load').catch(e=>console.warn('Data load timed out:',e&&e.message?e.message:e)); renderAuth(); renderAll(); await withTimeout(refreshBadgeCounts(),6000,'Badge refresh').catch(()=>{}); fetchPublicFlags(); pollIncomingCall(); touchActivity(); if(activityTimer)clearInterval(activityTimer); activityTimer=setInterval(touchActivity,300000); }
async function loadProfile(){ if(!live||!state.user)return; const {data,error}=await supabase.from('profiles').select('id,display_name,username,bio,avatar_path,created_at,is_verified,role,last_seen_at').eq('id',state.user.id).maybeSingle(); if(error){notice('Could not load your profile: '+error.message,'error');return;} state.profile=data; if(data)state.profiles.set(data.id,data); try{ var meta=(state.user&&state.user.app_metadata)||{}; if(data&&data.role&&meta.role&&String(meta.role).toLowerCase()!==String(data.role).toLowerCase()){ var cur=(await supabase.auth.getSession()).data.session; if(cur){ state.user=cur.user; } } }catch(e){} }
async function loadData(){
  if(live){
    const [profilesRes, postsRes]=await withTimeout(Promise.all([
      supabase.from('profiles').select('id,display_name,username,bio,avatar_path,created_at,is_verified,role,last_seen_at').order('created_at',{ascending:false}).limit(100),
      supabase.from('posts').select('id,author_id,body,media_path,media_type,created_at,moderation_hidden,is_pinned').eq('moderation_hidden',false).order('is_pinned',{ascending:false}).order('created_at',{ascending:false}).limit(60)
    ]),10000,'Community load').catch(e=>{ console.warn('Ethiogram community load timed out/failed:',e&&e.message?e.message:e); return [{data:[],error:null},{data:[],error:null}]; });
    if(profilesRes.error) notice('Could not load community: '+profilesRes.error.message,'error');
    if(postsRes.error) notice('Could not load feed: '+postsRes.error.message,'error');
    state.profiles=new Map((profilesRes.data||[]).map(p=>[p.id,p])); if(state.profile)state.profiles.set(state.profile.id,state.profile);
    state.posts=postsRes.data||[];
    if(state.user){
      const [followRes,blockRes,blockedByRes]=await Promise.all([
        supabase.from('follows').select('followed_id').eq('follower_id',state.user.id),
        supabase.from('blocks').select('blocked_id').eq('blocker_id',state.user.id),
        supabase.from('blocks').select('blocker_id').eq('blocked_id',state.user.id)
      ]);
      state.following=new Set((followRes.data||[]).map(x=>x.followed_id));state.blocked=new Set((blockRes.data||[]).map(x=>x.blocked_id));state.blockedBy=new Set((blockedByRes.data||[]).map(x=>x.blocker_id));
    }
  } else {
    state.profiles=new Map(state.demo.profile?[[state.demo.profile.id,state.demo.profile]]:[]);
    state.posts=state.demo.posts;
    state.following=new Set(state.demo.follows.filter(x=>x.follower_id===state.user?.id).map(x=>x.followed_id));
    state.blocked=new Set(state.demo.blocks.filter(x=>x.blocker_id===state.user?.id).map(x=>x.blocked_id));
    state.blockedBy=new Set(state.demo.blocks.filter(x=>x.blocked_id===state.user?.id).map(x=>x.blocker_id));
  }
}
async function refresh(){ await loadData(); await renderAll(); }
function renderAuth(){
  $('#account-label').textContent=state.profile?`@${state.profile.username} \u00b7 ${roleLabel(state.profile.role)}`:(signed()?'Signed in':'Not signed in');
  prefillRememberedCredentials();
  const rememberRow=$('#remember-signin-row'); if(rememberRow) rememberRow.hidden=state.authMode!=='signin'||state.authMethod!=='email';
  $('#auth-open').hidden=signed();$('#signout-button').hidden=!signed();try{syncComposeAvatar();}catch(e){}
  const moderationNav=$('#moderation-nav');if(moderationNav)moderationNav.hidden=!currentModerator();
  const ownerNav=$('#owner-hub-nav');if(ownerNav)ownerNav.hidden=!currentOwner();
  if(state.profile){$('#profile-name').value=state.profile.display_name||'';$('#profile-handle').value=state.profile.username||'';$('#profile-bio').value=state.profile.bio||'';$('#profile-avatar-preview').outerHTML=avatarMarkup(state.profile,true);try{const _ab=loadAbout(state.profile.id);if($('#profile-work'))$('#profile-work').value=_ab.work||'';if($('#profile-education'))$('#profile-education').value=_ab.education||'';if($('#profile-location'))$('#profile-location').value=_ab.location||'';if($('#profile-custom-url'))$('#profile-custom-url').value=_ab.customUrl||'';if($('#profile-mood'))$('#profile-mood').value=_ab.mood||'';if($('#profile-music'))$('#profile-music').value=_ab.music||'';if($('#profile-prompt-q1'))$('#profile-prompt-q1').value=_ab.promptQ1||'';if($('#profile-prompt-a1'))$('#profile-prompt-a1').value=_ab.promptA1||'';if($('#profile-prompt-q2'))$('#profile-prompt-q2').value=_ab.promptQ2||'';if($('#profile-prompt-a2'))$('#profile-prompt-a2').value=_ab.promptA2||'';if($('#profile-privacy-friends'))$('#profile-privacy-friends').value=_ab.privacyFriends||'public';if($('#profile-privacy-photos'))$('#profile-privacy-photos').value=_ab.privacyPhotos||'public';if($('#profile-featured-groups'))$('#profile-featured-groups').value=_ab.featuredGroups||'';if($('#profile-featured-pages'))$('#profile-featured-pages').value=_ab.featuredPages||'';if($('#profile-featured-videos'))$('#profile-featured-videos').value=_ab.featuredVideos||'';const _ip=$('#profile-intro-preview');if(_ip&&_ab.introDataUrl){_ip.innerHTML=_ab.introKind==='video'?'<video controls src="'+_ab.introDataUrl+'" style="width:100%;max-height:240px;border-radius:12px"></video>':'<audio controls src="'+_ab.introDataUrl+'" style="width:100%"></audio>';}const _cv=$('#profile-cover-preview');if(_cv){_cv.innerHTML=_ab.coverPath?('<img src="'+escapeHtml(_ab.coverPath)+'" alt="Cover preview">'):'<img src="icon-192.png" alt="Ethiogram">';}}catch(e){}} try{renderSettingsHeader();}catch(e){}
}
function nav(screen,{fromHistory=false}={}){showAppLoader();const fromScreen=state.screen;const isSettingsScreen=(typeof screen==='string'&&screen.indexOf('settings')===0);if(screen==='messages'&&fromScreen!=='messages'&&!fromHistory)state.messagesReturnScreen=fromScreen;if(isSettingsScreen&&fromScreen.indexOf('settings')!==0&&!fromHistory)state.settingsReturnScreen=fromScreen;if(screen!=='messages')document.body.classList.remove('chat-thread-open');if(screen!=='messages'&&screen!=='calls'&&callIsActive())endVoiceCall('ended','Call ended because you left the chat.',true);if(screen!=='messages'&&(state.voiceRecorder||state.voiceBlob))discardVoiceRecording();if(screen!=='messages'&&state.dmPeerId)stopConversationLive(true);if(screen==='ownerhub'&&!currentOwner()){notice('Owner access is restricted.','error');return;}if(screen==='moderation'&&!currentModerator()){notice('Moderator access is restricted.','error');return;}const previous=history.state;const activeScreen=screen==='member-profile'?(state.profileReturnScreen||'discover'):screen==='edit-profile'?'profile':screen;state.screen=screen;if(!fromHistory&&(!previous?.ethiogramAppRoute||previous.screen!==screen||previous.profileTargetId!==state.profileTargetId||previous.dmPeerId!==state.dmPeerId))pushRouteSnapshot();$$('.view').forEach(v=>v.hidden=v.dataset.screen!==screen);if(screen==='messages')requestAnimationFrame(syncMessageLayoutHeight);else state.dmRenderToken++;$$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===activeScreen));try{closeMenu();}catch(e){$('#sidebar').classList.remove('open');$('#menu-button').setAttribute('aria-expanded','false');}if(screen==='safety')renderSafety();if(screen==='messages')renderMessages();if(screen==='calls'){renderCalls();if(state.user)clearMissedCallCount();}if(screen==='notifications')renderNotifications();if(screen==='moderation')renderModeration();refreshBadgeCounts();if(screen==='ownerhub')renderOwnerHub();if(screen==='profile')renderProfilePosts();if(screen==='edit-profile'&&state.profile)renderAuth();if(screen==='member-profile')renderMemberProfile(false);if(screen==='discover')renderDiscover();if(screen==='groups')renderGroups();if(screen==='group-detail')renderGroupDetail();if(screen==='saved')renderSaved();if(screen==='live')renderLive();if(screen==='marketplace')renderMarketplace();if(screen==='events')renderEvents();if(screen==='settings-calls')try{syncCallsSettingsUI();}catch(e){}if(isSettingsScreen)try{renderSettings();}catch(e){}$('#main-content').focus({preventScroll:true});hideAppLoader();}
async function renderAll(){ renderAuth(); renderStories(); await renderFeed(); renderPeople();renderSafety(); if(state.screen==='messages')renderMessages(); if(state.screen==='calls')renderCalls(); if(state.screen==='notifications')renderNotifications(); if(state.screen==='profile')renderProfilePosts(); if(state.screen==='member-profile')renderMemberProfile(false);if(state.screen==='discover')renderDiscover();if(state.screen==='groups')renderGroups();if(state.screen==='group-detail')renderGroupDetail();if(state.screen==='saved')renderSaved();if(state.screen==='live')renderLive();if(state.screen==='marketplace')renderMarketplace();if(state.screen==='events')renderEvents();if(state.screen==='settings-calls')try{syncCallsSettingsUI();}catch(e){} if(currentModerator()&&state.screen==='moderation')renderModeration(); if(currentOwner()&&state.screen==='ownerhub')renderOwnerHub(); if((state.screen||'').indexOf('settings')===0)try{renderSettings();}catch(e){} }
function commentReactionControls(comment){
 const summary=comment._reactions||{};
 const labels={like:'👍',love:'❤️',laugh:'😂',wow:'😮',sad:'😢',angry:'😡',care:'🤗'};
 return `<div class="comment-reactions">${Object.entries(labels).map(([key,emoji])=>{const entry=summary[key]||{count:0,selected:false};return `<button type="button" class="comment-reaction ${entry.selected?'selected':''}" data-action="comment-react" data-id="${escapeHtml(comment.id)}" data-reaction="${key}" aria-label="${emoji} ${entry.count} reactions" aria-pressed="${Boolean(entry.selected)}">${emoji}${entry.count?` ${entry.count}`:''}</button>`;}).join('')}</div>`;
}
function renderCommentTree(comments,postId,parentId=null,depth=0){
 const children=comments.filter(c=>(c.parent_comment_id||null)===parentId);
 return children.map(c=>{
  const cp=profileOf(c.author_id),own=c.author_id===state.user?.id,edited=c.edited_at?'<span class="comment-edited">edited</span>':'';
  const nested=renderCommentTree(comments,postId,c.id,Math.min(depth+1,5));
  return `<div class="comment-thread" style="--comment-depth:${Math.min(depth,5)}"><article class="comment" data-comment="${escapeHtml(c.id)}"><div class="comment-byline"><span class="comment-avatar" aria-hidden="true">${avatarMarkup(cp)}</span><button type="button" class="profile-name-link comment-profile-link" data-action="open-profile" data-id="${escapeHtml(cp.id)}">${escapeHtml(cp.display_name||cp.username||'Member')}</button><span class="author-handle">@${escapeHtml(cp.username||'member')}</span>${edited}</div><div class="comment-body">${escapeHtml(c.body)}</div>${commentReactionControls(c)}<div class="comment-tools">${signed()?`<button class="text-button" type="button" data-action="reply-comment" data-id="${escapeHtml(c.id)}">Reply</button>`:''}${own?`<button class="text-button" type="button" data-action="edit-comment" data-id="${escapeHtml(c.id)}">Edit</button><button class="text-button warn" type="button" data-action="delete-comment" data-id="${escapeHtml(c.id)}">Delete</button>`:''}</div><div class="comment-edit-area" hidden><form class="edit-comment-form" data-id="${escapeHtml(c.id)}"><textarea name="comment" maxlength="500" required aria-label="Edit comment">${escapeHtml(c.body)}</textarea><div class="comment-form-actions"><button type="submit">Save</button><button type="button" class="text-button" data-action="cancel-edit">Cancel</button></div></form></div><div class="reply-composer" hidden><form class="comment-form" data-post="${escapeHtml(postId)}" data-parent="${escapeHtml(c.id)}"><input name="comment" maxlength="500" aria-label="Reply to comment" placeholder="Write a reply…" required><button type="submit">Reply</button></form></div></article>${nested}</div>`;
 }).join('');
}
let commentsPanelCache = null, commentsPanelScrollBottom = false;
function openCommentsPanel(postId, opts){
  const fromHistory = !!(opts && opts.fromHistory);
  if(!postId) return;
  state.commentsPanelPostId = postId; state.commentsPanelParentId = null; state.commentsPanelReplyName = '';
  commentsPanelScrollBottom = false;
  const form = $('#comments-panel-form'); if(form){ form.dataset.post = postId; form.dataset.parent = ''; }
  const panel = $('#comments-panel');
  if(panel){ panel.hidden = false; panel.classList.add('open'); }
  document.body.classList.add('comments-panel-open');
  state.commentsPanelOpen = true;
  if(!fromHistory){ try{ pushRouteSnapshot({ethiogramCommentsPanel:true, commentsPostId:postId}); }catch(e){} }
  renderCommentsPanel();
  setTimeout(()=>{ const inp = $('#comments-panel-input'); if(inp) inp.focus({preventScroll:true}); }, 320);
}
function closeCommentsPanel(opts){
  const o = opts||{};
  if(!state.commentsPanelOpen){ const p = $('#comments-panel'); if(p) p.hidden = true; document.body.classList.remove('comments-panel-open'); return; }
  if(!o.fromHistory && !o.viaBack){
    try{ if(history.state && history.state.ethiogramCommentsPanel){ history.back(); return; } }catch(e){}
  }
  const panel = $('#comments-panel');
  if(panel){ panel.classList.remove('open'); panel.hidden = true; }
  document.body.classList.remove('comments-panel-open');
  state.commentsPanelOpen = false;
}
async function renderCommentsPanel(){
  const list = $('#comments-panel-list'); if(!list) return;
  const postId = state.commentsPanelPostId;
  const base = state.posts.find(p=>p.id===postId);
  if(!base){ list.innerHTML = '<div class="empty-state"><strong>Post not found</strong>It may have been removed.</div>'; return; }
  try{
    const [hydrated] = await hydratePosts([base]);
    commentsPanelCache = hydrated;
    const comments = hydrated._comments||[];
    const countEl = $('#comments-panel-count');
    if(countEl) countEl.textContent = comments.length ? String(comments.length) : '';
    const titleEl = $('#comments-panel-title');
    if(titleEl){ const author = profileOf(base.author_id); titleEl.textContent = 'Comments · ' + (author.display_name||author.username||'Post'); }
    if(!comments.length){
      list.innerHTML = '<div class="comments-empty"><strong>No comments yet</strong><span>Be the first to reply — keep it kind.</span></div>';
    } else {
      list.innerHTML = renderCommentTree(comments, postId);
    }
  }catch(e){
    list.innerHTML = '<div class="empty-state"><strong>Could not load comments</strong>Check your connection and try again.</div>';
  }
  updateCommentsPanelReplyChip();
  const sc = $('#comments-panel-scroll');
  if(sc) sc.scrollTop = commentsPanelScrollBottom ? sc.scrollHeight : 0;
  commentsPanelScrollBottom = false;
}
function updateCommentsPanelReplyChip(){
  const chip = $('#comments-panel-reply-chip');
  const form = $('#comments-panel-form');
  if(form) form.dataset.parent = state.commentsPanelParentId || '';
  if(!chip) return;
  if(state.commentsPanelParentId){
    chip.hidden = false;
    chip.innerHTML = 'Replying to <strong>@' + escapeHtml(state.commentsPanelReplyName||'comment') + '</strong> <button type="button" id="comments-panel-reply-clear" aria-label="Cancel reply">×</button>';
    const c = $('#comments-panel-reply-clear');
    if(c) c.addEventListener('click', ()=>{ state.commentsPanelParentId=null; updateCommentsPanelReplyChip(); });
  } else {
    chip.hidden = true;
  }
}
function postCard(post){
 const p=profileOf(post.author_id); const liked=live?Boolean(post._liked):state.demo.likes.some(x=>x.post_id===post.id&&x.user_id===state.user?.id); const comments=live?(post._comments||[]):state.demo.comments.filter(c=>c.post_id===post.id); const likeCount=live?(post._likeCount||0):state.demo.likes.filter(x=>x.post_id===post.id).length;
 const own=state.user?.id===post.author_id; const blocked=state.blocked.has(post.author_id); const media=Boolean(post.media_path&&['image','video'].includes(post.media_type));
 const viewCount=Number(post._viewCount||0);
 return `<article class="post-card card" data-post="${escapeHtml(post.id)}"><header class="post-head"><button type="button" class="profile-avatar-link" data-action="open-profile" data-id="${escapeHtml(p.id)}" aria-label="Open ${escapeHtml(p.display_name||'Community member')}’s profile">${avatarMarkup(p)}</button><div class="author-meta"><button class="author-name profile-name-link" data-action="open-profile" data-id="${escapeHtml(p.id)}">${escapeHtml(p.display_name||'Community member')}</button><div class="author-handle">@${escapeHtml(p.username||'member')}</div></div><time class="post-time">${escapeHtml(stamp(post.created_at))}</time></header>${post.body?`<p class="post-body">${escapeHtml(post.body)}</p>`:''}${(()=>{const _ex=postExtras()[post.id];return metaBadges(post,_ex)+pollHtml(post,_ex);})()}${mediaMarkup(post)}${media?`<div class="post-insights"><span class="post-view-count" data-post-views="${escapeHtml(post.id)}" title="Unique signed-in viewers; counted once per account">${viewCount} ${viewCount===1?'view':'views'}</span></div>`:''}<div class="post-actions"><button class="action-button ${liked?'liked':''}" data-action="like" data-id="${escapeHtml(post.id)}" ${!signed()?'title="Sign in to like"':''}><svg class="action-icon like-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="M20.8 8.7c0 5.1-8.8 10.3-8.8 10.3S3.2 13.8 3.2 8.7A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z"/></svg><span>${likeCount?`${likeCount} `:''}Like</span></button>${likeCount?`<button class="action-button view-likers" data-action="view-likers" data-id="${escapeHtml(post.id)}">View likes</button>`:''}<button class="action-button" data-action="comments" data-id="${escapeHtml(post.id)}"><svg class="action-icon comment-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-9.5A7.5 7.5 0 0 1 10.5 4h2A7.5 7.5 0 0 1 20 11.5Z"/><path d="M8 10h8M8 14h5"/></svg><span>${comments.length?`${comments.length} `:''}Comment</span></button><button class="action-button" data-action="save-post" data-id="${escapeHtml(post.id)}">Save</button>${!own&&signed()&&!blocked?`<button class="action-button" data-action="message" data-id="${escapeHtml(post.author_id)}">✉ Message</button><button class="action-button" data-action="follow" data-id="${escapeHtml(post.author_id)}">${state.following.has(post.author_id)?'Following':'＋ Follow'}</button><button class="action-button" data-action="feed-hide" data-id="${escapeHtml(post.id)}">Hide</button><button class="action-button" data-action="feed-snooze" data-id="${escapeHtml(post.author_id)}">Snooze</button><button class="action-button" data-action="block" data-id="${escapeHtml(post.author_id)}">Block</button><button class="action-button warn" data-action="report" data-id="${escapeHtml(post.id)}">Report</button>`:''}${own?`<button class="action-button warn" data-action="delete-post" data-id="${escapeHtml(post.id)}">Delete</button><button class="action-button" data-action="feed-pin" data-id="${escapeHtml(post.id)}">${post.is_pinned?'Pinned':'Pin'}</button>`:''}${currentOwner()?`<button class="action-button admin-context-button" data-action="admin-post" data-id="${escapeHtml(post.id)}" aria-label="Review post in owner dashboard">🛡 ${staffLabel()}</button>`:''}</div><div class="comment-area" id="comments-${escapeHtml(post.id)}" hidden><div class="comment-list">${renderCommentTree(comments,post.id)}</div>${signed()?`<form class="comment-form" data-post="${escapeHtml(post.id)}" data-parent=""><input name="comment" maxlength="500" aria-label="Write a comment" placeholder="Add a comment…" required><button type="submit">Send</button></form>`:''}</div></article>`;
}
async function hydratePosts(posts){
 if(!live||!posts.length)return posts.map(p=>{const comments=state.demo.comments.filter(c=>c.post_id===p.id).map(c=>{const reactions=(state.demo.commentReactions||[]).filter(r=>r.comment_id===c.id);const summary={};for(const r of reactions){summary[r.reaction]??={count:0,selected:false};summary[r.reaction].count++;if(r.user_id===state.user?.id)summary[r.reaction].selected=true;}return {...c,_reactions:summary};});return {...p,_liked:false,_likeCount:0,_comments:comments,_viewCount:0};});
 const ids=posts.map(p=>p.id); const [likes,comments]=await Promise.all([supabase.from('likes').select('post_id,user_id').in('post_id',ids),supabase.from('comments').select('id,post_id,author_id,body,created_at,parent_comment_id,edited_at').in('post_id',ids).eq('moderation_hidden',false).order('created_at')]);
 if(likes.error)console.warn(likes.error);if(comments.error)console.warn(comments.error);
 const allLikes=likes.data||[],allComments=comments.data||[]; const userId=state.user?.id;
 const missing=[...new Set(allComments.map(c=>c.author_id))].filter(id=>!state.profiles.has(id));
 if(missing.length){const res=await supabase.from('profiles').select('id,display_name,username,bio,avatar_path').in('id',missing);(res.data||[]).forEach(p=>state.profiles.set(p.id,p));}
 let reactionMap=new Map();
 if(userId&&allComments.length){const {data,error}=await supabase.rpc('get_comment_reaction_summary',{p_comment_ids:allComments.map(c=>c.id)});if(error)console.warn('Comment reactions unavailable:',error.message);else for(const row of data||[]){if(!reactionMap.has(row.comment_id))reactionMap.set(row.comment_id,{});reactionMap.get(row.comment_id)[row.reaction]={count:Number(row.reaction_count)||0,selected:Boolean(row.viewer_reacted)};}}
 const commentRows=allComments.map(c=>({...c,_reactions:reactionMap.get(c.id)||{}}));
 const mediaPosts=posts.filter(p=>p.media_path&&['image','video'].includes(p.media_type));
 const viewEntries=await Promise.all(mediaPosts.map(async p=>{const {data,error}=await supabase.rpc('get_post_view_count',{p_post_id:p.id});return [p.id,error?0:Number(data)||0];}));
 const viewMap=new Map(viewEntries);
 return posts.map(p=>({...p,_liked:allLikes.some(x=>x.post_id===p.id&&x.user_id===userId),_likeCount:allLikes.filter(x=>x.post_id===p.id).length,_comments:commentRows.filter(c=>c.post_id===p.id),_viewCount:viewMap.get(p.id)||0}));
}
function observeMediaViews(host){
 if(state.viewObserver){state.viewObserver.disconnect();state.viewObserver=null;}
 if(!live||!signed()||!('IntersectionObserver' in window))return;
 state.viewObserver=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting||entry.intersectionRatio<0.55)continue;const media=entry.target,card=media.closest('.post-card'),postId=card?.dataset.post;if(!postId||state.observedMediaViews.has(postId))continue;state.observedMediaViews.add(postId);state.viewObserver.unobserve(card);supabase.rpc('record_post_view',{p_post_id:postId}).then(({data,error})=>{if(error){console.warn('Media view could not be counted:',error.message);return;}const count=Number(data)||0;$$(`[data-post-views="${CSS.escape(postId)}"]`).forEach(el=>{el.textContent=`${count} ${count===1?'view':'views'}`;});}).catch(error=>console.warn('Media view could not be counted:',error));}}, {threshold:[0.55]});
 host.querySelectorAll('.post-media').forEach(media=>state.viewObserver.observe(media));
}
async function renderFeed(){
 const host=$('#feed-list'); if(!host)return;
 let posts=[...state.posts].filter(p=>!state.blocked.has(p.author_id)&&!isHiddenPost(p.id)&&!isSnoozedAuthor(p.author_id)); const _ft=followedTopics(); if(_ft.length)posts=posts.filter(p=>_ft.some(t=>String(p.body||'').includes(t))||state.following.has(p.author_id)||p.author_id===state.user?.id); posts.sort((a,b)=>{const pa=a.is_pinned?0:1,pb=b.is_pinned?0:1;if(pa!==pb)return pa-pb;return new Date(b.created_at)-new Date(a.created_at);}); if(state.feedMode==='following')posts=posts.filter(p=>state.following.has(p.author_id)); try{const _seen=Number(localStorage.getItem(uxKey('seen_at'))||0);const _cu=document.getElementById('feed-catchup');if(_cu){const _new=posts.filter(p=>new Date(p.created_at)>_seen).length;_cu.hidden=_new>0;if(!_cu.hidden)_cu.firstElementChild.textContent='✓ You’re all caught up';}renderTopicBar();}catch(e){}
 if(!posts.length){feedRenderedOnce=true;host.innerHTML=`<div class="empty-state"><strong>${state.feedMode==='following'?'Your feed is ready to grow':'It’s quiet here—for now'}</strong>${state.feedMode==='following'?'Follow people in Discover and their public posts will show here.':'Be the first to share a thought with the community.'}</div>`;return;}
 if(!feedRenderedOnce)host.innerHTML=SKELETON_HTML;
 const hydrated=await hydratePosts(posts);feedRenderedOnce=true;host.innerHTML=hydrated.map(postCard).join('');observeMediaViews(host);
}
function renderPeople(){
 const host=$('#people-list'); if(!host)return;
 const q=$('#people-search')?.value.trim().toLowerCase()||'';
 const people=[...state.profiles.values()].filter(p=>p.id!==state.user?.id&&!state.blocked.has(p.id)&&(!q||`${p.display_name} ${p.username} ${p.bio}`.toLowerCase().includes(q)));
 if(!people.length){host.innerHTML=`<div class="empty-state"><strong>No profiles to show yet</strong>${q?'Try another search.':'When people join Ethiogram, you can find them here.'}</div>`;return;}
 host.innerHTML=people.map(p=>{const following=state.following.has(p.id),name=p.display_name||'Community member',id=escapeHtml(p.id);return `<article class="person-card">${avatarMarkup(p)}<div class="person-content"><button type="button" class="person-name profile-name-link" title="${escapeHtml(name)}" data-action="open-profile" data-id="${id}">${escapeHtml(name)}</button><div class="author-handle">@${escapeHtml(p.username||'member')}</div><div class="person-actions"><button type="button" class="person-action ${following?'is-following':'is-follow'}" data-action="follow" data-id="${id}" aria-label="${following?'Unfollow':'Follow'} ${escapeHtml(name)}" title="${following?'Unfollow':'Follow'}"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${following?'<path d="m5 12 4.2 4.2L19 6.5"/>':'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.4 2.6-5.2 6.5-5.2 2 0 3.5.6 4.6 1.7M19 9v7M15.5 12.5h7"/>'}</svg><span class="visually-hidden">${following?'Unfollow':'Follow'}</span></button><button type="button" class="person-action is-message" data-action="message" data-id="${id}" aria-label="Message ${escapeHtml(name)}" title="Message"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-9.5A7.5 7.5 0 0 1 10.5 4h2A7.5 7.5 0 0 1 20 11.5Z"/><path d="M8 10h8M8 14h5"/></svg><span class="visually-hidden">Message</span></button><button type="button" class="person-action is-block" data-action="block" data-id="${id}" aria-label="Block ${escapeHtml(name)}" title="Block"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/></svg><span class="visually-hidden">Block</span></button>${currentOwner()?`<button type="button" class="person-action is-admin admin-context-button" data-action="admin-profile" data-id="${id}" aria-label="Owner actions for ${escapeHtml(name)}" title="🛡 ${staffLabel()}"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 2.8v5.2c0 4.6-3 8.2-7 10-4-1.8-7-5.4-7-10V5.8L12 3Z"/></svg><span class="visually-hidden">Admin</span></button>`:''}</div><p class="person-bio">${escapeHtml(p.bio||'No bio yet.')}</p></div></article>`;}).join('');
}
async function renderProfilePosts(){return renderMemberProfile(true);}
async function openPublicProfile(id){
 if(!id)return;
 state.profileReturnScreen=state.screen==='member-profile'?(state.profileReturnScreen||'discover'):state.screen;
 state.profileTargetId=id;nav('member-profile');
}
async function renderMemberProfile(ownProfileView=false){
 const host=$(ownProfileView?'#my-profile-content':'#member-profile-content');if(!host)return;
 const id=ownProfileView?state.user?.id:state.profileTargetId;if(!id){host.innerHTML='<div class="empty-state"><strong>Sign in to view your profile</strong>Your profile and posts will appear here.</div>';return;}
 if(state.user&&(state.blocked.has(id)||state.blockedBy.has(id))){host.innerHTML='<div class="empty-state"><strong>Profile unavailable</strong>This profile can’t be viewed while a block is in effect.</div>';return;}
 host.innerHTML='<div class="empty-state">Loading profile…</div>';
 let profile=state.profiles.get(id)||(state.profile?.id===id?state.profile:null);
 if(live){const {data,error}=await supabase.from('profiles').select('id,display_name,username,bio,avatar_path,created_at,is_verified,role,last_seen_at').eq('id',id).maybeSingle();if(error){host.innerHTML=`<div class="empty-state"><strong>Couldn’t load this profile</strong>${escapeHtml(error.message)}</div>`;return;}if(!data){host.innerHTML='<div class="empty-state"><strong>Profile unavailable</strong>This profile may no longer be public.</div>';return;}profile=data;state.profiles.set(id,data);}
 if(!profile){host.innerHTML='<div class="empty-state"><strong>Profile unavailable</strong>This member isn’t available in the current preview.</div>';return;}
 let posts=[];
 if(live){const {data,error}=await supabase.from('posts').select('id,author_id,body,media_path,media_type,created_at,moderation_hidden,is_pinned').eq('author_id',id).eq('moderation_hidden',false).order('is_pinned',{ascending:false}).order('created_at',{ascending:false}).limit(60);if(error){host.innerHTML=`<div class="empty-state"><strong>Couldn’t load this member’s posts</strong>${escapeHtml(error.message)}</div>`;return;}posts=data||[];}
 else posts=state.posts.filter(post=>post.author_id===id&&!post.moderation_hidden);
 const own=state.user?.id===id, name=profile.display_name||profile.username||'Community member';
 const about=loadAbout(id);
 const cover=about.coverPath;
 const tab=state.profileTab||'posts';
 const backLabel=({feed:'Home feed',discover:'Discover',messages:'Messages',profile:'My profile',notifications:'Notifications'})[state.profileReturnScreen]||'previous page';
 // real counts
 let followerIds=[], followingIds=[];
 if(live){try{const [fr,fl]=await Promise.all([supabase.from('follows').select('follower_id').eq('followed_id',id),supabase.from('follows').select('followed_id').eq('follower_id',id)]);followerIds=fr.error?[]:(fr.data||[]).map(x=>x.follower_id);followingIds=fl.error?[]:(fl.data||[]).map(x=>x.followed_id);}catch(e){}}
 else{followingIds=[...state.following];}
 const postCount=posts.length;
 const statsHtml=`<div class="fb-stats" role="group" aria-label="Profile counts"><button type="button" class="fb-stat" data-action="profile-tab" data-id="posts"><strong>${postCount}</strong><span>Posts</span></button><button type="button" class="fb-stat" data-action="profile-people" data-id="followers"><strong>${followerIds.length}</strong><span>Followers</span></button><button type="button" class="fb-stat" data-action="profile-people" data-id="following"><strong>${followingIds.length}</strong><span>Following</span></button></div>`;
 const actions=own?`<button class="button button-secondary" type="button" data-action="edit-profile">Edit profile</button><button class="button button-secondary" type="button" data-action="open-settings" data-id="settings">Settings</button><button class="button button-secondary" type="button" id="ux-share-profile">Share profile</button>`:`<button type="button" class="button button-primary" data-action="follow" data-id="${escapeHtml(id)}">${state.following.has(id)?'Following':'Follow'}</button><button type="button" class="button button-secondary" data-action="message" data-id="${escapeHtml(id)}" ${!signed()?'title="Sign in to message"':''}>Message</button><button type="button" class="button button-secondary" data-action="call-peer" data-id="${escapeHtml(id)}">Call</button>${signed()?`<button type="button" class="text-button" data-action="block" data-id="${escapeHtml(id)}">${state.blocked.has(id)?'Unblock':'Block'}</button><button type="button" class="text-button warn" data-action="report-account" data-id="${escapeHtml(id)}">Report</button>`:''}`;
 const _mutual=(ownProfileView||!state.user)?[]:mutualList(state.user.id,id); const _mutualHtml=(!ownProfileView&&state.user&&_mutual.length)?`<div class="mutual-box"><strong>${_mutual.length} mutual friend${_mutual.length===1?'':'s'}</strong> ${_mutual.slice(0,4).map(pid=>{const p=profileOf(pid);return `<button type="button" class="text-button" data-action="open-profile" data-id="${escapeHtml(pid)}">${escapeHtml(p.display_name||p.username||'Member')}</button>`;}).join(' · ')}</div>`:''; const _feat=featuredPhotos(posts); const _featHtml=_feat.length?`<div class="featured-box"><h2>Featured photos</h2><div class="fb-photo-grid">${_feat.map(p=>`<img src="${escapeHtml(publicMediaUrl(p.media_path))}" alt="Featured">`).join('')}</div></div>`:''; try{const _b=loadAbout(id).birthday; if(_b&&(!ownProfileView||true)){const _bd=new Date(_b); if(!isNaN(_bd.getTime())){}} }catch(e){} const _tabs=['posts','about','photos','videos','friends','albums','checkins']; const tabsHtml=`<nav class="fb-tabs" role="tablist" aria-label="Profile sections">${_tabs.map(t=>`<button type="button" role="tab" aria-selected="${tab===t}" class="fb-tab ${tab===t?'active':''}" data-action="profile-tab" data-id="${t}">${({posts:'Posts',about:'About',photos:'Photos',videos:'Videos',friends:'Friends',albums:'Albums',checkins:'Check-ins'})[t]||t}</button>`).join('')}</nav>`;
 // highlights
 const hls=loadHighlights(id);
 const highlightsHtml=`<div class="fb-highlights"><div class="fb-highlights-head"><h2>Highlights</h2>${own?'<button type="button" class="text-button" data-action="highlight-new" data-id="'+escapeHtml(id)+'">+ New</button>':''}</div><div class="fb-highlights-row">${hls.length?hls.map(h=>`<div class="fb-highlight-item"><button type="button" class="fb-highlight-circle" data-action="highlight-open" data-id="${escapeHtml(h.id)}" data-owner="${escapeHtml(id)}" aria-label="Open highlight ${escapeHtml(h.title)}"><img src="${escapeHtml(highlightCoverImg(id,h))}" alt="${escapeHtml(h.title)}"></button><span class="fb-highlight-title">${escapeHtml(h.title)}</span>${own?`<span class="fb-highlight-tools"><button type="button" class="text-button" data-action="highlight-cover" data-id="${escapeHtml(h.id)}" data-owner="${escapeHtml(id)}" title="Change cover">Cover</button><button type="button" class="text-button warn" data-action="highlight-delete" data-id="${escapeHtml(h.id)}" data-owner="${escapeHtml(id)}" aria-label="Delete highlight">Delete</button></span>`:''}</div>`).join(''):`<span class="muted small">${own?'Stories you save as highlights will live here even after 24 hours.':'No highlights yet.'}</span>`}</div></div>`;
 // tab content
 let tabHtml='';
 if(tab==='about'){
   const joined=profile.created_at?new Intl.DateTimeFormat('en',{year:'numeric',month:'long',timeZone:'Africa/Addis_Ababa'}).format(new Date(profile.created_at)):'';
   const rows=[['Work',about.work],['Education',about.education],['Location',about.location],['Birthday',about.birthday?new Intl.DateTimeFormat('en',{month:'long',day:'numeric',timeZone:'Africa/Addis_Ababa'}).format(new Date(about.birthday)):''],['Joined',joined],['Custom URL',about.customUrl?'@'+about.customUrl:'']].filter(r=>r[1]);
   const introHtml=about.introDataUrl?('<div class="intro-box">'+(about.introKind==='video'?('<video controls preload="metadata" src="'+escapeHtml(about.introDataUrl)+'" style="width:100%;max-height:240px;border-radius:12px"></video>'):('<audio controls src="'+escapeHtml(about.introDataUrl)+'" style="width:100%"></audio>'))+'</div>'):'';
   const moodHtml=(about.mood||about.music)?('<section class="card mood-card"><h2>Now</h2>'+(about.mood?('<div class="fb-about-row"><strong>Mood</strong><span>'+escapeHtml(about.mood)+'</span></div>'):'')+(about.music?('<div class="fb-about-row"><strong>Listening to</strong><span>'+escapeHtml(about.music)+'</span></div>'):'')+'</section>'):'';
   const promptHtml=(about.promptQ1||about.promptQ2)?('<section class="card prompt-card"><h2>Prompts</h2>'+(about.promptQ1?('<div class="prompt-row"><strong>'+escapeHtml(about.promptQ1)+'</strong><p>'+escapeHtml(about.promptA1||'')+'</p></div>'):'')+(about.promptQ2?('<div class="prompt-row"><strong>'+escapeHtml(about.promptQ2)+'</strong><p>'+escapeHtml(about.promptA2||'')+'</p></div>'):'')+'</section>'):'';
   const featHtml=(about.featuredGroups||about.featuredPages||about.featuredVideos)?('<section class="card featured-extra"><h2>Featured</h2>'+(about.featuredGroups?('<div class="fb-about-row"><strong>Groups</strong><span>'+escapeHtml(about.featuredGroups)+'</span></div>'):'')+(about.featuredPages?('<div class="fb-about-row"><strong>Pages</strong><span>'+escapeHtml(about.featuredPages)+'</span></div>'):'')+(about.featuredVideos?('<div class="fb-about-row"><strong>Videos</strong><span>'+escapeHtml(about.featuredVideos)+'</span></div>'):'')+'</section>'):'';
   const act=activityLogFor(id,posts);
   const actHtml=act.length?('<section class="card activity-card"><h2>Activity</h2>'+act.slice(0,12).map(a=>'<div class="fb-about-row"><strong>'+escapeHtml(a.title)+'</strong><span>'+escapeHtml(stamp(a.t))+' - '+escapeHtml(a.desc||'')+'</span></div>').join('')+'</section>'):'';
   const privacyNote=(about.privacyFriends||about.privacyPhotos)?('<p class="muted small">Friends list: '+escapeHtml(about.privacyFriends||'public')+' · Photos: '+escapeHtml(about.privacyPhotos||'public')+'</p>'):'';
   tabHtml=introHtml+`<section class="card fb-about"><h2>About</h2>${profile.bio?`<p class="member-profile-bio">${escapeHtml(profile.bio)}</p>`:''}${rows.length?rows.map(r=>`<div class="fb-about-row"><strong>${escapeHtml(r[0])}</strong><span>${escapeHtml(r[1])}</span></div>`).join(''):'<p class="muted small">Add work, education and location in Edit profile.</p>'}${privacyNote}${own?'<button class="button button-secondary" type="button" data-action="edit-profile">Edit About</button>':''}</section>`+moodHtml+promptHtml+featHtml+actHtml;
 } else if(tab==='photos'){
   const byAuthor=storiesByAuthor();const storyImgs=(byAuthor.get(id)||[]).filter(s=>s.kind!=='video').map(s=>s.media);
   const postImgs=posts.filter(p=>p.media_path&&(!p.media_type||p.media_type!=='video')).map(p=>publicMediaUrl(p.media_path));
   const all=[...postImgs,...storyImgs];
   tabHtml=`<section class="card fb-photos"><h2>Photos</h2>${all.length?`<div class="fb-photo-grid">${all.map(u=>`<button type="button" class="fb-photo-thumb" data-action="highlight-open" data-owner="${escapeHtml(id)}" data-id=""><img src="${escapeHtml(u)}" alt="Photo" loading="lazy"></button>`).join('')}</div>`:'<p class="muted small">No photos yet. Photos from posts and stories appear here.</p>'}</section>`;
 } else if(tab==='videos'){
   const vids=posts.filter(pp=>pp.media_path&&(pp.media_type==='video'||pp.media_type==='video/mp4'||pp.media_type==='video/webm'));
   tabHtml=`<section class="card fb-photos"><h2>Videos</h2>${vids.length?`<div class="fb-photo-grid">${vids.map(pp=>`<div class="fb-video-thumb"><video controls preload="metadata" src="${'${'}escapeHtml(publicMediaUrl(pp.media_path))}" style="width:100%;height:100%;object-fit:cover;border-radius:10px"></video></div>`).join('')}</div>`:'<p class="muted small">No videos yet. Video posts appear here.</p>'}</section>`;
 } else if(tab==='albums'){
   const albums=loadAlbums(id); const isOwn=own;
   tabHtml=`<section class="card fb-photos"><h2>Albums (${albums.length})</h2>${isOwn?`<form id="album-form" class="album-form"><input id="album-title" maxlength="60" placeholder="Album name" required><button type="submit" class="button button-primary">Create album</button><p class="muted small">Albums group your posts by theme.</p></form>`:''}${albums.length?albums.map(a=>{const items=(a.postIds||[]).map(pid=>posts.find(pp=>pp.id===pid)).filter(Boolean);return `<div class="album-card"><strong>${'${'}escapeHtml(a.title)}</strong><span class="muted small"> · ${items.length} item${items.length===1?'':'s'}</span><div class="fb-photo-grid">${items.slice(0,6).map(pp=>`<img src="${'${'}escapeHtml(publicMediaUrl(pp.media_path))}" alt="Album photo" loading="lazy">`).join('')}</div>${isOwn?`<button type="button" class="text-button warn" data-action="album-delete" data-id="${'${'}escapeHtml(a.id)}">Delete album</button>`:''}</div>`;}).join(''):'<p class="muted small">No albums yet. Create one to organize your best photos.</p>'}</section>`;
 } else if(tab==='checkins'){
   const checks=loadCheckins(id); const isOwn2=own;
   tabHtml=`<section class="card fb-about"><h2>Check-ins</h2>${isOwn2?`<form id="checkin-form" class="checkin-form"><input id="checkin-place" maxlength="80" placeholder="Where are you? e.g. Addis Ababa" required><button type="submit" class="button button-primary">Check in</button></form>`:''}${checks.length?checks.map(c=>`<div class="checkin-row"><span>📍</span><div><strong>${'${'}escapeHtml(c.place)}</strong><div class="muted small">${'${'}escapeHtml(stamp(c.at))}</div></div></div>`).join(''):'<p class="muted small">No check-ins yet.</p>'}</section>`;
 } else if(tab==='friends'){
   const rowFor=(pid)=>{const p=profileOf(pid);return `<div class="friend-row">${avatarMarkup(p)}<button type="button" class="profile-name-link" data-action="open-profile" data-id="${escapeHtml(pid)}">${escapeHtml(p.display_name||p.username||'Member')}</button><span class="author-handle">@${escapeHtml(p.username||'member')}</span>${state.user&&pid!==state.user.id?`<button type="button" class="button button-secondary" data-action="follow" data-id="${escapeHtml(pid)}">${state.following.has(pid)?'Following':'Follow'}</button>`:''}</div>`;};
   tabHtml=`<section class="card fb-friends"><h2>Following (${followingIds.length})</h2>${followingIds.length?followingIds.map(rowFor).join(''):'<p class="muted small">Not following anyone yet.</p>'}<h2>Followers (${followerIds.length})</h2>${followerIds.length?followerIds.map(rowFor).join(''):'<p class="muted small">No followers yet.</p>'}</section>`;
 } else {
   tabHtml=`<div class="member-wall-heading"><div><h2>${own?'Your posts':escapeHtml(name)+'’s posts'}</h2></div></div><div id="member-profile-posts" class="post-list" data-profile-posts>${posts.length?(await hydratePosts(posts)).map(postCard).join(''):'<div class="empty-state"><strong>No posts yet</strong></div>'}</div>`;
 }
 const _comp=profileCompleteness(profile,about,posts,followerIds,followingIds);
  const _compHtml=own?('<div class="completeness"><div class="completeness-head"><strong>Profile '+_comp+'% complete</strong><span class="muted small">Add a photo, bio and About to reach 100%.</span></div><div class="completeness-bar" role="progressbar" aria-valuenow="'+_comp+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+_comp+'%"></i></div></div>'):'';
  host.innerHTML=`${ownProfileView?'':`<button type="button" class="text-button profile-back" data-action="profile-back" aria-label="Back to ${escapeHtml(backLabel)}">‹ Back to ${escapeHtml(backLabel)}</button>`}<section class="fb-profile-card card"><div class="fb-cover">${cover?`<img src="${escapeHtml(cover)}" alt="Cover photo">`:''}<div class="fb-cover-fallback" aria-hidden="true"><img class="fb-cover-logo" src="icon-192.png" alt=""></div></div><div class="fb-profile-head"><div class="fb-avatar-wrap">${avatarMarkup(profile,true)}</div><div class="fb-profile-meta"><p class="eyebrow">COMMUNITY PROFILE</p><h1>${escapeHtml(name)}</h1><div class="author-handle">@${escapeHtml(profile.username||'member')} · ${roleLabel(profile.role)}</div></div><div class="fb-profile-actions">${actions}${!own&&currentOwner()?`<button type="button" class="text-button admin-context-button" data-action="admin-profile" data-id="${escapeHtml(id)}">🛡 ${staffLabel()}</button>`:''}</div></div>${profile.bio?`<p class="fb-profile-bio">${escapeHtml(profile.bio)}</p>`:''}${statsHtml}${_compHtml}${_mutualHtml}${tabsHtml}${_featHtml}${highlightsHtml}</section>${tabHtml}`;
 observeMediaViews(host.querySelector('[data-profile-posts]'));
  try{const _af=document.getElementById('album-form'); if(_af) _af.addEventListener('submit', e=>{e.preventDefault(); const t=document.getElementById('album-title')?.value.trim(); if(!t)return; const uid=state.user.id; const list=loadAlbums(uid); list.unshift({id:'alb_'+Date.now(),title:t,postIds:posts.slice(0,6).map(pp=>pp.id),at:Date.now()}); saveAlbums(uid,list); notice('Album created: '+t,'success'); renderProfilePosts();});}catch(e){}
  try{const _cf2=document.getElementById('checkin-form'); if(_cf2) _cf2.addEventListener('submit', e=>{e.preventDefault(); const t=document.getElementById('checkin-place')?.value.trim(); if(!t)return; const uid=state.user.id; const list=loadCheckins(uid); list.unshift({place:t,at:new Date().toISOString()}); saveCheckins(uid,list); notice('Checked in: '+t,'success'); renderProfilePosts();});}catch(e){} try{const _sb=document.getElementById('ux-share-profile'); if(_sb)_sb.addEventListener('click',openShareSheet);}catch(e){} try{if(ownProfileView){const bd=document.getElementById('profile-birthday'); if(bd)bd.value=loadAbout(state.user.id).birthday||''; const fs=document.getElementById('avatar-frame-select'); if(fs)fs.value=frameClass();}}catch(e){}
}
async function renderSafety(){
 const blocks=$('#blocked-list'), reports=$('#my-reports'); if(!signed()){blocks.innerHTML='<div class="empty-state">Sign in to manage blocks and reports.</div>';reports.innerHTML='';return;}
 let blockedProfiles=[];let ownReports=[];
 if(live){const ids=[...state.blocked]; if(ids.length){const r=await supabase.from('profiles').select('id,display_name,username').in('id',ids);blockedProfiles=r.data||[];}const r=await supabase.from('reports').select('id,target_type,reason,status,created_at').eq('reporter_id',state.user.id).order('created_at',{ascending:false}).limit(30);ownReports=r.data||[];}
 else {blockedProfiles=[...state.blocked].map(id=>profileOf(id));ownReports=state.demo.reports.filter(r=>r.reporter_id===state.user.id);}
 blocks.innerHTML=blockedProfiles.length?blockedProfiles.map(p=>`<div class="stack-row"><div class="row-main"><strong>${escapeHtml(p.display_name||'Member')}</strong><div class="author-handle">@${escapeHtml(p.username||'member')}</div></div><button class="button button-secondary" data-action="unblock" data-id="${escapeHtml(p.id)}">Unblock</button></div>`).join(''):'<p class="muted small">No blocked accounts.</p>';
 reports.innerHTML=ownReports.length?ownReports.map(r=>`<div class="stack-row"><div class="row-main"><strong>${escapeHtml(r.reason)}</strong><p>${escapeHtml(r.target_type)} · ${escapeHtml(r.status||'received')} · ${escapeHtml(stamp(r.created_at))}</p></div></div>`).join(''):'<p class="muted small">No reports submitted.</p>';
}
async function renderModeration(){
 const host=$('#moderation-list'); if(!currentModerator()){host.innerHTML='<div class="empty-state">Moderator access is restricted.</div>';return;}
 let reports=[];if(live){const r=await supabase.from('reports').select('*').order('created_at',{ascending:true}).limit(100);if(r.error){host.innerHTML=`<div class="empty-state">Could not load reports: ${escapeHtml(r.error.message)}</div>`;return;}reports=r.data||[];}else reports=state.demo.reports;
 if(!reports.length){host.innerHTML='<div class="empty-state"><strong>Queue is clear</strong>New community reports will appear here.</div>';return;}
 host.innerHTML=reports.map(r=>`<article class="stack-row"><div class="row-main"><strong>${escapeHtml(r.reason)} · ${escapeHtml(r.status||'new')}</strong><p>${escapeHtml(r.details||'No additional details')}<br>Target: ${escapeHtml(r.target_type)} ${escapeHtml(r.target_id)} · ${escapeHtml(stamp(r.created_at))}</p></div>${r.target_type==='post'?`<button class="button button-secondary" data-action="hide-post" data-id="${escapeHtml(r.target_id)}">Hide post</button>`:''}<button class="button button-primary" data-action="resolve-report" data-id="${escapeHtml(r.id)}">Resolve</button></article>`).join('');
}

let adminChartData=[];
let adminDataErrors={profiles:null,posts:null,reports:null};
function adminLocalDayKey(date){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Addis_Ababa',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);return `${parts.find(x=>x.type==='year').value}-${parts.find(x=>x.type==='month').value}-${parts.find(x=>x.type==='day').value}`;}
function fmtBytes(v){if(v===null||v===undefined||Number.isNaN(Number(v)))return 'Unavailable';const n=Number(v);if(n<1024)return n+' B';const u=['KB','MB','GB','TB'];let i=-1;let x=n;do{x/=1024;i++;}while(x>=1024&&i<u.length-1);return `${x.toFixed(x<10?1:0)} ${u[i]}`;}
function pctDelta(cur,prior){if(prior===null||prior===undefined||prior===0)return null;const d=((cur-prior)/prior)*100;return `${d>0?'+':''}${d.toFixed(0)}% vs prior period`;}
function flagEnabled(id){return Boolean(adminFlags.find(f=>f.id===id)?.enabled);}
async function fetchPublicFlags(){try{const {data}=await supabase.rpc('ethiogram_public_flags');if(data){publicFlags={pause_signups:Boolean(data.pause_signups),maintenance_mode:Boolean(data.maintenance_mode)};if(publicFlags.maintenance_mode&&!currentOwner()){document.body.classList.add('maintenance-on');const m=$('#maintenance-screen');if(m)m.hidden=false;renderMaintenanceScreen();}}}catch(e){console.warn(e);}}
function renderMaintenanceScreen(){const m=$('#maintenance-screen');if(!m)return;m.hidden=false;m.innerHTML='<div class="maintenance-card"><strong>Ethiogram is in maintenance mode</strong><p>The owner is working on the site. Please check back soon.</p></div>';}
async function touchActivity(){if(!live||!state.user)return;try{await supabase.rpc('ethiogram_touch_activity');}catch(e){}}
function computeAdminAlerts(){const a=[];if((adminSnap?.highSeverityReports||0)>0)a.push({text:`${adminSnap.highSeverityReports} high-severity report${adminSnap.highSeverityReports===1?'':'s'} waiting`,view:'queue'});if(adminSnap?.storagePct!==null&&adminSnap?.storagePct!==undefined&&adminSnap.storagePct>=85)a.push({text:`Storage at ${adminSnap.storagePct}%`,view:'overview'});if(flagEnabled('maintenance_mode'))a.push({text:'Maintenance mode is ON',view:'flags'});if(flagEnabled('pause_signups'))a.push({text:'Sign-ups are paused',view:'flags'});return a;}
function adminRangeBounds(){const now=new Date();const ds=new Date(now.getTime()+3*60*60*1000);ds.setUTCHours(0,0,0,0);ds.setTime(ds.getTime()-3*60*60*1000);let start,end;if(adminRange===1){start=new Date(now.getTime()-24*60*60*1000);end=now;}else{start=new Date(ds.getTime()-(adminRange-1)*24*60*60*1000);end=now;}return {start,end};}
async function fetchAdminData(){
 if(!live||!currentOwner())return;
 adminLoading=true;
 const {start,end}=adminRangeBounds();
 const {data,error}=await supabase.rpc('ethiogram_admin_v26_snapshot',{p_from:start.toISOString(),p_to:end.toISOString()});
 if(error){adminDataErrors={profiles:error.message,posts:error.message,reports:error.message};adminLoading=false;return;}
 adminSnap=data||{};
 adminProfiles=adminSnap.profiles||[];adminPosts=adminSnap.posts||[];adminReports=adminSnap.reports||[];
 adminAudit=adminSnap.audit||[];adminBroadcasts=adminSnap.broadcasts||[];adminApiKeys=adminSnap.apiKeys||[];adminLegal=adminSnap.legal||[];adminHashtags=adminSnap.trendingHashtags||[];adminFlags=adminSnap.flags||[];
 adminCounts={members:adminSnap.members,posts:adminSnap.posts,reports:adminSnap.pendingReports,newToday:new Date().toISOString().slice(0,10)===adminLocalDayKey(new Date())?adminSnap.newSignups:null};
 adminDataErrors={profiles:null,posts:null,reports:null};
 adminAlerts=computeAdminAlerts();
 const trend=adminSnap.trend||[];const activeDaily=adminSnap.activeDaily||[];
 adminChartData=trend.map(t=>{const a=activeDaily.find(x=>x.day===t.day);return {label:new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'Africa/Addis_Ababa'}).format(new Date(String(t.day).slice(0,10)+'T00:00:00Z')),signups:Number(t.signups||0),posts:Number(t.posts||0),active:Number(a?.active||0)};});
 try{
   smsUsageError=null;
   const {data:smsData, error:smsErr} = await supabase.from('sms_usage').select('id,phone,purpose,provider_cost_usd,created_at,user_id').order('created_at',{ascending:false}).limit(100);
   if(smsErr) throw smsErr;
   smsUsageRows = smsData || [];
 }catch(e){ smsUsageRows=null; smsUsageError=(e && e.message) || String(e); }
 adminLoading=false;
}
function adminSmsCosts(){
 if(smsUsageError) return `<section class="admin-card"><div class="admin-card-head"><div><h2>SMS / OTP costs</h2><p>Cost tracking is not ready yet — nothing is invented here.</p></div></div><p class="admin-data-note">Missing table: ${escapeHtml(smsUsageError)}. Owner: open Supabase SQL Editor for project cpsfuapyvxmapqsonjrm, run <code>supabase/migrations/v70-sms-gateway.sql</code> once in Supabase SQL Editor (project cpsfuapyvxmapqsonjrm), deploy Edge Functions <code>otp-send</code>, <code>otp-verify</code>, <code>gateway-claim</code> and <code>gateway-report</code> (verify JWT OFF), then refresh. Until then phone codes cannot queue in <code>sms_queue</code>; the spare-phone gateway must be online to actually send.</p></section>`;
 if(!smsUsageRows) return `<section class="admin-card"><div class="admin-card-head"><div><h2>SMS / OTP costs</h2><p>Loading usage…</p></div></div></section>`;
 const rows = smsUsageRows;
 const totalCost = rows.reduce((sum,r)=>sum+Number(r.provider_cost_usd||0),0);
 const counts = {};
 rows.forEach(r=>{ counts[r.purpose]=(counts[r.purpose]||0)+1; });
 const chargeFor50 = totalCost / 0.5;
 const earning = chargeFor50 - totalCost;
 const maskPhone = (ph)=>{ const s=String(ph||''); if(s.length<8) return s||'—'; return s.slice(0,4)+'…'+s.slice(-4); };
 const rowHtml = rows.slice(0,20).map(r=>`<article class="admin-post-card"><div class="admin-post-head"><strong>${escapeHtml(String(r.purpose||'otp').toUpperCase())}</strong><span>${escapeHtml(stamp(r.created_at))}</span></div><p>${escapeHtml(maskPhone(r.phone))} · $${Number(r.provider_cost_usd||0).toFixed(4)}</p></article>`).join('');
 return `<section class="admin-card"><div class="admin-card-head"><div><h2>SMS / OTP costs (v70 gateway)</h2><p>Real rows from the <code>sms_usage</code> table. Owner-only.</p></div></div><div class="admin-kpis" style="grid-template-columns:repeat(2,1fr)"><article class="admin-kpi"><span>Codes logged</span><strong>${rows.length}</strong><small>${Object.entries(counts).map(([k,v])=>`${escapeHtml(k)}: ${v}`).join(' · ')||'No verified codes yet'}</small></article><article class="admin-kpi"><span>Provider cost</span><strong>$${totalCost.toFixed(4)}</strong><small>Ethio Telecom gateway airtime ~1 ETB per code via spare SIM (v70-gateway); older Twilio rows keep their recorded USD</small></article><article class="admin-kpi"><span>Charge for 50% margin</span><strong>$${chargeFor50.toFixed(4)}</strong><small>Cost ÷ 0.5 per code</small></article><article class="admin-kpi"><span>Earning at 50%</span><strong>$${earning.toFixed(4)}</strong><small>OTP stays free — no charging enabled in v70</small></article></div>${rows.length?`<div class="admin-stack">${rowHtml}</div><p class="admin-data-note">Showing the latest ${Math.min(rows.length,20)} of ${rows.length} rows. Counts appear only after a phone code is verified (user_id is known then).</p>`:'<p class="admin-data-note">No phone codes logged yet. otp-send logs each queued code in sms_queue + sms_usage (gateway airtime ~1 ETB) via the Edge Function; verified codes get the user linked on otp-verify.</p>'}</section>`;
}
function adminBarChart(){
 const max=Math.max(1,...adminChartData.flatMap(x=>[x.signups,x.posts,x.active]));
 const period=adminRange===1?'last 24 hours':`last ${adminRange} days`;
 return `<section class="admin-card admin-chart-card"><div class="admin-card-head"><div><h2>Community activity</h2><p>Sign-ups, posts and active users in ${period}; Addis Ababa time.</p></div></div><div class="admin-range-pills" role="group" aria-label="Chart period">${[1,7,30].map(n=>`<button type="button" data-admin-range="${n}" class="${adminRange===n?'active':''}">${n===1?'24h':`${n}d`}</button>`).join('')}</div><div class="admin-chart-legend"><span><i class="profile-dot"></i> Sign-ups</span><span><i class="post-dot"></i> Posts</span><span><i class="active-dot"></i> Active</span></div><div class="admin-chart ${adminRange===30?'month':''}" role="img" aria-label="Community activity, ${period}">${adminChartData.map(x=>`<div class="admin-chart-day"><div class="admin-bars"><i class="profile-bar" style="height:${x.signups?Math.max(5,x.signups/max*100):0}%"></i><i class="post-bar" style="height:${x.posts?Math.max(5,x.posts/max*100):0}%"></i><i class="active-bar" style="height:${x.active?Math.max(5,x.active/max*100):0}%"></i></div><small>${escapeHtml(x.label)}</small></div>`).join('')}</div><p class="admin-data-note">Real aggregated counts from profiles, posts and activity tables.</p></section>`;
}
function adminOverview(){
 const s=adminSnap||{};
 const activeDelta=pctDelta(s.active??0,s.activePrior);
 const newDelta=pctDelta(s.newSignups??0,s.newSignupsPrior);
 const storageTxt=fmtBytes(s.storageBytes);
 const storageSub=s.storagePct!==null&&s.storagePct!==undefined?`${s.storagePct}% of quota`:(s.storageBytes!==null?`${storageTxt} used · no quota configured`:'No storage data');
 const alerts=(adminAlerts||[]).map(a=>`<div class="admin-alert danger"><strong>${escapeHtml(a.text)}</strong><button type="button" class="button button-primary" data-admin-view="${escapeHtml(a.view)}">Review</button></div>`).join('');
 return `<div class="admin-alerts">${alerts}</div><div class="admin-kpis"><article class="admin-kpi"><span>Active Users</span><strong>${s.active??'—'}</strong><small>${activeDelta||'No prior period data'}</small></article><article class="admin-kpi"><span>New Sign-Ups</span><strong>${s.newSignups??'—'}</strong><small>${newDelta||'No prior period data'}</small></article><article class="admin-kpi"><span>Pending Reports</span><strong>${s.pendingReports??adminCounts.reports??'—'}</strong><small>${s.highSeverityReports?`${s.highSeverityReports} high severity`:pctDelta(s.pendingReports??0,0)||'Open reports'}</small></article><article class="admin-kpi"><span>Server / Storage</span><strong>${storageTxt}</strong><small>${storageSub}</small></article></div>${adminBarChart()}<section class="admin-card"><div class="admin-card-head"><div><h2>Quick actions</h2><p>${s.members??adminCounts.members??'—'} members · ${s.posts??adminCounts.posts??'—'} posts</p></div></div><div class="admin-quick-actions"><button type="button" data-admin-view="queue">Review queue <span>${s.pendingReports??'—'}</span></button><button type="button" data-admin-view="users">Manage users</button><button type="button" data-admin-view="content">Review content</button></div></section>${adminSmsCosts()}`;
}
function adminQueue(){
 if(adminDataErrors.reports)return `<div class="empty-state"><strong>Queue unavailable</strong>${escapeHtml(adminDataErrors.reports)}</div>`;
 if(adminReports===null)return '<div class="empty-state"><strong>Queue unavailable</strong>Reports could not be read.</div>';
 if(adminReports.length>=100)return '<div class="admin-data-note">Showing the first 100 open reports.</div>'+adminQueueCards();
 return adminQueueCards();
}
function adminQueueCards(){
 if(!adminReports.length)return '<div class="admin-empty"><strong>Queue is clear</strong><span>No new community reports.</span></div>';
 const q=adminSearch.trim().toLowerCase();const rows=adminReports.filter(r=>!q||`${r.id||''} ${r.target_id||''} ${r.reason||''} ${r.details||''} ${r.target_type||''}`.toLowerCase().includes(q));
 if(!rows.length)return '<div class="admin-empty"><strong>No matching reports</strong></div>';
 return `<div class="admin-stack">${rows.map(r=>{
   const target=r.target_type==='post'?adminPosts.find(p=>p.id===r.target_id):adminProfiles.find(p=>p.id===r.target_id);
   const targetUser=r.target_type==='post'?(target?profileOf(target.author_id):null):target;
   const reportCount=adminReports.filter(x=>x.target_id===r.target_id).length;
   const strikes=adminAudit.filter(a=>a.target_id===r.target_id||(targetUser&&a.target_id===targetUser.id)).length;
   const sev=r.severity||'medium';
   const isPost=r.target_type==='post';
   return `<article class="admin-report-card sev-${sev}"><div class="admin-report-top"><span class="admin-reason">${escapeHtml(r.reason||'Needs review')}</span><span class="admin-reason-count">${reportCount} report${reportCount===1?'':'s'}</span><span class="admin-time">${escapeHtml(stamp(r.created_at))}</span></div><div class="admin-report-copy"><strong>${targetUser?`@${escapeHtml(targetUser.username||'member')}`:`${escapeHtml(r.target_type)} · ${escapeHtml(String(r.target_id).slice(0,8))}`}</strong><p class="admin-strikes">Strike history: ${strikes} prior admin actions · ${reportCount} report${reportCount===1?'':'s'}</p><p>${escapeHtml(r.details||'No extra description was provided.')}</p>${isPost&&target?.body?`<blockquote>${escapeHtml(target.body)}</blockquote>`:''}${isPost&&target?.media_path?mediaMarkup(target):''}</div><div class="admin-report-actions sticky"><button type="button" class="button button-secondary admin-btn-dismiss" data-admin-action="dismiss-report" data-id="${escapeHtml(r.id)}">Dismiss</button>${isPost?`<button type="button" class="button admin-btn-hide" data-admin-action="hide-post" data-id="${escapeHtml(r.target_id)}">Hide Post</button>`:''}<button type="button" class="button button-danger admin-btn-ban" data-admin-action="ban-user" data-id="${escapeHtml(targetUser?targetUser.id:r.target_id)}">Ban User</button></div></article>`;
 }).join('')}</div>`;
}
function adminUsers(){
 if(adminLoading)return '<div class="empty-state">Loading member directory…</div>';
 if(adminDataErrors.profiles)return `<div class="empty-state"><strong>Member directory unavailable</strong>${escapeHtml(adminDataErrors.profiles)}</div>`;
 const q=adminSearch.trim().toLowerCase();
 const rows=adminProfiles.filter(p=>{
   if(adminUserFilter==='verified'&&!p.is_verified)return false;
   if(adminUserFilter==='suspended'&&!p.is_suspended)return false;
   if(adminUserFilter==='staff'&&!['moderator','admin','owner'].includes(p.role||'user'))return false;
   return !q||`${p.display_name||''} ${p.username||''}`.toLowerCase().includes(q);
 });
 return `<section class="admin-card"><div class="admin-filter-row"><div class="admin-filter-pills">${[['all','All'],['verified','Verified'],['suspended','Suspended'],['staff','Staff']].map(([k,t])=>`<button type="button" data-admin-filter="${k}" class="${adminUserFilter===k?'active':''}">${t}</button>`).join('')}</div><label class="admin-search"><span class="sr-only">Search members</span><input type="search" data-admin-search placeholder="Search name or @handle" value="${escapeHtml(adminSearch)}"></label></div><div class="admin-member-list">${rows.length?rows.map(p=>`<button type="button" class="admin-member-row" data-admin-user="${escapeHtml(p.id)}"><span class="admin-avatar">${p.avatar_path?`<img class="admin-avatar-image" src="${escapeHtml(publicMediaUrl(p.avatar_path))}" alt="">`:escapeHtml(initials(p))}</span><span class="admin-member-main"><strong>${escapeHtml(p.display_name||'Community member')}${p.is_verified?' ✓':''}</strong><small>@${escapeHtml(p.username||'member')} · joined ${escapeHtml(stamp(p.created_at))}</small></span><span class="admin-state ${p.is_suspended?'suspended':''}"><i class="status-dot ${p.is_suspended?'off':'on'}"></i>${p.is_suspended?'Suspended':'Active'}</span><span aria-hidden="true">›</span></button>`).join(''):'<div class="admin-empty"><strong>No matching accounts</strong></div>'}</div><p class="admin-data-note">Full profile metadata is available in the detail sheet.</p></section>`;
}
function adminContent(){
 if(adminLoading)return '<div class="empty-state">Loading posts…</div>';
 if(adminDataErrors.posts)return `<div class="empty-state"><strong>Content unavailable</strong>${escapeHtml(adminDataErrors.posts)}</div>`;
 const rows=adminPosts.filter(p=>!adminSearch||String(p.body||'').toLowerCase().includes(adminSearch.toLowerCase())||String(profileOf(p.author_id).username||'').toLowerCase().includes(adminSearch.toLowerCase())||String(p.id||'').toLowerCase().includes(adminSearch.toLowerCase()));
 const tags=adminHashtags.length?`<section class="admin-card"><div class="admin-card-head"><div><h2>Trending hashtags</h2><p>Last 7 days, real counts from post text.</p></div></div><div class="admin-tags">${adminHashtags.map(t=>`<button type="button" class="admin-tag" data-admin-tag="${escapeHtml(t.tag)}">#${escapeHtml(t.tag)} · ${t.c}</button>`).join('')}</div></section>`:'';
 const mediaItems=rows.filter(p=>p.media_path);
 const media=mediaItems.length?`<section class="admin-card"><div class="admin-card-head"><div><h2>Media management</h2><p>${mediaItems.length} posts with media.</p></div></div><div class="admin-stack">${mediaItems.map(p=>`<article class="admin-post-card"><div class="admin-post-head"><strong>@${escapeHtml(profileOf(p.author_id).username||'member')}</strong><span>${escapeHtml(stamp(p.created_at))}</span></div>${mediaMarkup(p)}<div class="admin-report-actions"><button type="button" class="button button-secondary" data-admin-action="remove-media" data-id="${escapeHtml(p.id)}">Remove media</button><button type="button" class="button button-secondary" data-admin-action="hide-post" data-id="${escapeHtml(p.id)}">Hide post</button></div></article>`).join('')}</div></section>`:'';
 return `${tags}<section class="admin-card"><div class="admin-filter-row"><div><h2>Recent posts</h2><p>Pinned posts appear first in the feed.</p></div><label class="admin-search"><span class="sr-only">Search posts</span><input type="search" data-admin-search placeholder="Search post text or @handle" value="${escapeHtml(adminSearch)}"></label></div><div class="admin-stack">${rows.length?rows.map(p=>`<article class="admin-post-card"><div class="admin-post-head"><strong>@${escapeHtml(profileOf(p.author_id).username||'member')}</strong><span>${escapeHtml(stamp(p.created_at))}</span><span class="admin-state ${p.moderation_hidden?'suspended':''}">${p.is_pinned?'📌 Pinned':p.moderation_hidden?'Hidden':'Visible'}</span></div><p>${escapeHtml(p.body||'Media-only post')}</p>${p.media_path?mediaMarkup(p):''}<div class="admin-report-actions"><button type="button" class="button button-secondary" data-admin-action="admin-open-user" data-id="${escapeHtml(p.author_id)}">View author</button>${!p.is_pinned?`<button type="button" class="button button-secondary" data-admin-action="pin-post" data-id="${escapeHtml(p.id)}">Pin</button>`:`<button type="button" class="button button-secondary" data-admin-action="unpin-post" data-id="${escapeHtml(p.id)}">Unpin</button>`}${!p.moderation_hidden?`<button type="button" class="button button-secondary" data-admin-action="hide-post" data-id="${escapeHtml(p.id)}">Hide post</button>`:`<button type="button" class="button button-secondary" data-admin-action="restore-post" data-id="${escapeHtml(p.id)}">Restore</button>`}</div></article>`).join(''):'<div class="admin-empty">No accessible posts found.</div>'}</div></section>${media}`;
}
function adminFlagsView(){
 const rows=adminFlags.length?adminFlags.map(f=>`<article class="admin-flag-row"><div><strong>${escapeHtml(f.id)}</strong><small>${escapeHtml(f.description||'')}</small></div><button type="button" class="admin-toggle ${f.enabled?'on':''}" data-admin-action="toggle-flag" data-id="${escapeHtml(f.id)}" aria-pressed="${Boolean(f.enabled)}">${f.enabled?'ON':'OFF'}</button></article>`).join(''):'<div class="admin-empty">No feature flags configured.</div>';
 return `<section class="admin-card"><div class="admin-card-head"><div><h2>Feature Flags / Kill Switches</h2><p>Pause sign-ups and maintenance mode are enforced on the live site.</p></div></div>${rows}<p class="admin-data-note">Changes require slide-to-confirm and are audit-logged.</p></section>`;
}
function adminStaffView(){
 const staff=adminProfiles.filter(p=>['moderator','admin','owner'].includes(p.role||'user'));
 return `<section class="admin-card"><div class="admin-card-head"><div><h2>Staff Roles & Permissions</h2><p>${staff.length} staff members. Tap a person to change role.</p></div></div><div class="admin-member-list">${staff.length?staff.map(p=>`<button type="button" class="admin-member-row" data-admin-user="${escapeHtml(p.id)}"><span class="admin-avatar">${p.avatar_path?`<img class="admin-avatar-image" src="${escapeHtml(publicMediaUrl(p.avatar_path))}" alt="">`:escapeHtml(initials(p))}</span><span class="admin-member-main"><strong>${escapeHtml(p.display_name||'Member')}</strong><small>@${escapeHtml(p.username||'member')}</small></span><span class="admin-state">${escapeHtml(p.role)}</span><span aria-hidden="true">›</span></button>`).join(''):'<div class="admin-empty">No staff accounts.</div>'}</div></section>`;
}
function adminBroadcastsView(){
 const hist=adminBroadcasts.length?`<section class="admin-card"><div class="admin-card-head"><div><h2>Sent broadcasts</h2></div></div><div class="admin-stack">${adminBroadcasts.map(b=>`<article class="admin-post-card"><div class="admin-post-head"><strong>${escapeHtml(b.title)}</strong><span>${escapeHtml(stamp(b.created_at))}</span></div><p>${escapeHtml(b.body)}</p><small>${b.recipient_count??0} recipients · ${escapeHtml(b.audience)}</small></article>`).join('')}</div></section>`:'';
 return `<section class="admin-card"><div class="admin-card-head"><div><h2>Mass Broadcasts</h2><p>Sent as in-app notifications and Web Push to subscribed devices.</p></div></div><label class="admin-field"><span>Title</span><input id="bc-title" type="text" placeholder="Announcement title"></label><label class="admin-field"><span>Message</span><textarea id="bc-body" rows="3" placeholder="Write the broadcast"></textarea></label><label class="admin-field"><span>Audience</span><select id="bc-audience"><option value="all">All members</option><option value="verified">Verified only</option><option value="staff">Staff only</option></select></label><button type="button" class="button button-primary" data-admin-action="send-broadcast">Send broadcast</button></section>${hist}`;
}
function adminAuditView(){
 return `<section class="admin-card"><div class="admin-card-head"><div><h2>Audit Logs</h2><p>Every admin action, latest first.</p></div></div><div class="admin-stack">${adminAudit.length?adminAudit.map(a=>`<article class="admin-audit-row"><strong>${escapeHtml(a.action)}</strong><small>${escapeHtml(a.target_type||'')} ${escapeHtml(String(a.target_id||'').slice(0,8))} · by ${escapeHtml(String(a.actor_role||''))} · ${escapeHtml(stamp(a.created_at))}</small></article>`).join(''):'<div class="admin-empty">No audit entries yet.</div>'}</div></section>`;
}
function adminKeysView(){
 const rows=adminApiKeys.length?adminApiKeys.map(k=>`<article class="admin-key-row"><div><strong>${escapeHtml(k.name)}</strong><small>${escapeHtml(k.key_prefix)}••••${escapeHtml(k.key_last4)}</small></div><span class="admin-state ${k.is_active?'':'suspended'}">${k.is_active?'Active':'Revoked'}</span>${k.is_active?`<button type="button" class="button button-secondary" data-admin-action="revoke-key" data-id="${escapeHtml(k.id)}">Revoke</button>`:''}</article>`).join(''):'<div class="admin-empty">No API keys.</div>';
 return `<section class="admin-card"><div class="admin-card-head"><div><h2>API Keys</h2><p>Only masked prefixes are shown. Full keys appear once at creation.</p></div></div>${rows}<label class="admin-field"><span>New key name</span><input id="key-name" type="text" placeholder="Service name"></label><button type="button" class="button button-primary" data-admin-action="create-key">Create key</button><div id="key-output"></div></section>`;
}
function adminLegalView(){
 const rows=adminLegal.length?adminLegal.map(l=>`<article class="admin-legal-card"><div class="admin-card-head"><div><h3>${escapeHtml(l.title)} <small>v${l.version}</small></h3></div></div><label class="admin-field"><span>Title</span><input type="text" value="${escapeHtml(l.title)}" data-legal-title="${escapeHtml(l.id)}"></label><label class="admin-field"><span>Body</span><textarea rows="6" data-legal-body="${escapeHtml(l.id)}">${escapeHtml(l.body)}</textarea></label><button type="button" class="button button-primary" data-admin-action="save-legal" data-id="${escapeHtml(l.id)}">Save policy</button></article>`).join(''):'<div class="admin-empty">No legal policies.</div>';
 return `<section class="admin-card"><div class="admin-card-head"><div><h2>Legal Policies</h2><p>Saved versions of Terms and Privacy.</p></div></div>${rows}</section>`;
}
function adminGlobalResults(){
 const q=adminGlobalQuery.trim().toLowerCase();if(!q)return '';
 const users=adminProfiles.filter(p=>!q||`${p.username||''} ${p.display_name||''} ${p.id}`.toLowerCase().includes(q)).slice(0,5);
 const posts=adminPosts.filter(p=>p.id.toLowerCase().includes(q)||String(p.body||'').toLowerCase().includes(q)).slice(0,5);
 const reports=adminReports.filter(r=>r.id.toLowerCase().includes(q)||String(r.target_id).toLowerCase().includes(q)).slice(0,5);
 if(!users.length&&!posts.length&&!reports.length)return `<div class="admin-search-results"><p class="admin-data-note">No matches for “${escapeHtml(q)}”.</p></div>`;
 let h='<div class="admin-search-results">';
 h+=users.map(p=>`<button type="button" data-admin-user="${escapeHtml(p.id)}">👤 @${escapeHtml(p.username||'member')} — ${escapeHtml(p.display_name||'')}</button>`).join('');
 h+=posts.map(p=>`<button type="button" data-admin-post="${escapeHtml(p.id)}">📝 Post ${escapeHtml(String(p.id).slice(0,8))} — ${escapeHtml(String(p.body||'').slice(0,60))}</button>`).join('');
 h+=reports.map(r=>`<button type="button" data-admin-view="queue">⚑ Report ${escapeHtml(String(r.id).slice(0,8))} — ${escapeHtml(r.reason||'')}</button>`).join('');
 return h+'</div>';
}
function paintAdmin(){
 const host=$('#owner-hub-content');if(!host)return;
 const titles={overview:'Overview',queue:'Moderation Queue',users:'Users',content:'Content',flags:'Feature Flags',staff:'Staff Roles',broadcasts:'Broadcasts',audit:'Audit Logs',keys:'API Keys',legal:'Legal Policies'};
 const title=titles[adminView]||'Overview';
 let body='';
 if(adminView==='overview')body=adminOverview();
 else if(adminView==='queue')body=adminQueue();
 else if(adminView==='users')body=adminUsers();
 else if(adminView==='content')body=adminContent();
 else if(adminView==='flags')body=adminFlagsView();
 else if(adminView==='staff')body=adminStaffView();
 else if(adminView==='broadcasts')body=adminBroadcastsView();
 else if(adminView==='audit')body=adminAuditView();
 else if(adminView==='keys')body=adminKeysView();
 else if(adminView==='legal')body=adminLegalView();
 else body=adminOverview();
 const alertCount=(adminAlerts||[]).length;
 const bellState=alertCount>0?`🔔 ${alertCount}`:'🔔';
 host.innerHTML=`<div class="admin-shell"><header class="admin-topbar"><button type="button" class="admin-icon-button admin-touch" data-admin-drawer aria-label="Open owner tools">☰</button><button type="button" class="admin-switcher" data-admin-switcher aria-label="Switch owner screen"><h2>${title}</h2><span>⌄</span></button><button type="button" class="admin-icon-button admin-touch" data-admin-global aria-label="Global search" title="Search @username, post or report">⌕</button><button type="button" class="admin-icon-button admin-touch admin-alert-button" data-admin-alerts aria-label="Alerts, ${alertCount} urgent" title="Alerts">${bellState}</button><button type="button" class="admin-icon-button admin-touch" data-admin-refresh aria-label="Refresh dashboard" title="Refresh">↻</button></header><div class="admin-global-row" ${adminGlobalQuery!==''?'':'hidden'}><input type="search" data-admin-global-input placeholder="Jump to @username, post ID, or report…" value="${escapeHtml(adminGlobalQuery)}">${adminGlobalResults()}</div><div class="admin-alerts-panel" hidden><strong>Alerts</strong>${adminAlerts&&adminAlerts.length?adminAlerts.map(a=>`<div class="admin-alert danger"><strong>${escapeHtml(a.text)}</strong><button type="button" class="button button-primary" data-admin-view="${escapeHtml(a.view)}">Review</button></div>`).join(''):'<p class="muted small">No urgent alerts.</p>'}</div><div class="admin-switcher-panel" hidden>${['overview','queue','users','content'].map(v=>`<button type="button" data-admin-view="${v}" class="${adminView===v?'active':''}">${v[0].toUpperCase()+v.slice(1)}</button>`).join('')}</div>${adminDrawerOpen?`<div class="admin-drawer-backdrop" data-admin-close-drawer><aside class="admin-drawer" aria-label="More owner controls"><div class="admin-drawer-head"><strong>More controls</strong><button type="button" data-admin-close-drawer aria-label="Close drawer">×</button></div><button type="button" data-admin-view="flags">Feature Flags / Kill Switches</button><button type="button" data-admin-view="staff">Staff Roles & Permissions</button><button type="button" data-admin-view="broadcasts">Mass Broadcasts</button><button type="button" data-admin-view="audit">Audit Logs</button><button type="button" data-admin-view="keys">API Keys</button><button type="button" data-admin-view="legal">Legal Policies</button></aside></div>`:''}<main class="admin-main">${body}</main><nav class="admin-bottom-tabs" aria-label="Owner dashboard">${[['overview','Overview','⌂'],['queue','Queue',`⚑${adminCounts.reports>0?`<b>${adminCounts.reports}</b>`:''}`],['users','Users','♙'],['content','Content','▤'],['more','More','☰']].map(([v,t,icon])=>`<button type="button" data-admin-view="${v}" class="admin-touch ${adminView===v?'active':''}"><span>${icon}</span><small>${t}</small></button>`).join('')}</nav><dialog class="admin-user-sheet" data-admin-sheet><div class="admin-sheet-grabber"></div><button type="button" class="admin-sheet-close" data-admin-close-sheet aria-label="Close">×</button><div data-admin-sheet-content></div></dialog></div>`;
 bindAdminControls();
 const gi=$('.admin-topbar [data-admin-global-input], .admin-global-row [data-admin-global-input]',host);
}
let pendingAdminUserId=null, pendingAdminPostId=null;
async function renderOwnerHub(){
 const host=$('#owner-hub-content');if(!host)return;
 if(!currentOwner()){host.innerHTML='<div class="empty-state">Owner access is restricted.</div>';return;}
 if(!live){host.innerHTML='<div class="empty-state"><strong>Live owner tools unavailable</strong>Sign in to the connected Ethiogram service.</div>';return;}
 paintAdmin(); await fetchAdminData(); paintAdmin();
 if(pendingAdminUserId){const id=pendingAdminUserId;pendingAdminUserId=null;openAdminUser(id);}
 if(pendingAdminPostId){const id=pendingAdminPostId;pendingAdminPostId=null;openAdminPost(id);}
}
function confirmSlide(title,detail=""){
 return new Promise(resolve=>{
  const old=$('#slide-confirm');if(old)old.remove();
  const wrap=document.createElement('div');wrap.id='slide-confirm';wrap.className='slide-confirm-wrap';
  wrap.innerHTML=`<div class="slide-confirm-card"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(detail)}</p><div class="slide-track"><input type="range" min="0" max="100" value="0" aria-label="Slide to confirm"><span class="slide-label">Slide to confirm →</span></div><div class="slide-confirm-actions"><button type="button" class="button button-secondary" data-cancel>Cancel</button></div></div>`;
  document.body.appendChild(wrap);
  const range=wrap.querySelector('input[type=range]');const cancel=wrap.querySelector('[data-cancel]');
  let done=false;
  const close=v=>{if(done)return;done=true;wrap.remove();resolve(v);};
  cancel.addEventListener('click',()=>close(false));
  wrap.addEventListener('click',e=>{if(e.target===wrap)close(false);});
  range.addEventListener('input',()=>{if(Number(range.value)>=100){range.value=100;close(true);}});
  range.addEventListener('change',()=>{if(Number(range.value)<100)range.value=0;});
  setTimeout(()=>{if(!done){window.addEventListener('keydown',function k(e){if(e.key==='Escape'){close(false);window.removeEventListener('keydown',k);}});}},50);
 });
}
async function adminAction(p_action,p_id,p_payload,afterMsg){
 const {error}=await supabase.rpc('ethiogram_admin_v26_action',{p_action,p_id:p_id||null,p_payload:p_payload||{}});
 if(error){notice(error.message,'error');return false;}
 notice(afterMsg||'Saved.','success');await fetchAdminData();paintAdmin();await loadData();renderAll();return true;
}
function bindAdminControls(){
 const host=$('#owner-hub-content');if(!host||host.dataset.adminBound)return;host.dataset.adminBound='1';
 host.addEventListener('click',async e=>{
  const view=e.target.closest('[data-admin-view]');if(view){if(view.dataset.adminView==='more'){adminDrawerOpen=true;paintAdmin();return;}adminView=view.dataset.adminView;adminDrawerOpen=false;paintAdmin();return;}
  if(e.target.closest('[data-admin-global')){const inp=$('.admin-global-row [data-admin-global-input]',host);const row=$('.admin-global-row',host);row.hidden=false;inp?.focus();return;}
  if(e.target.closest('[data-admin-switcher]')){const panel=$('.admin-switcher-panel',host);panel.hidden=!panel.hidden;return;}
  if(e.target.closest('[data-admin-alerts]')){const panel=$('.admin-alerts-panel',host);panel.hidden=!panel.hidden;return;}
  if(e.target.closest('[data-admin-drawer]')){adminDrawerOpen=true;paintAdmin();return;}
  if(e.target.closest('[data-admin-close-drawer]')){adminDrawerOpen=false;paintAdmin();return;}
  if(e.target.closest('[data-admin-refresh]')){await fetchAdminData();paintAdmin();return;}
  const postHit=e.target.closest('[data-admin-post]');if(postHit){openAdminPost(postHit.dataset.adminPost);return;}
  const filter=e.target.closest('[data-admin-filter]');if(filter){adminUserFilter=filter.dataset.adminFilter;paintAdmin();return;}
  const user=e.target.closest('[data-admin-user]');if(user){openAdminUser(user.dataset.adminUser);return;}
  const tag=e.target.closest('[data-admin-tag]');if(tag){adminSearch='#'+tag.dataset.adminTag;paintAdmin();return;}
  if(e.target.closest('[data-admin-close-sheet]')){const d=$('[data-admin-sheet]',host);if(d?.open)d.close();return;}
  const action=e.target.closest('[data-admin-action]');if(!action)return;
  const id=action.dataset.id;const act=action.dataset.adminAction;
  if(act==='hide-post'){if(!confirm('Hide this post from the community? You can restore it later.'))return;await adminAction('hide_post',id,{},'Post hidden.');return;}
  if(act==='restore-post'){await adminAction('restore_post',id,{},'Post restored.');return;}
  if(act==='pin-post'){await adminAction('pin_post',id,{},'Post pinned.');return;}
  if(act==='unpin-post'){await adminAction('unpin_post',id,{},'Post unpinned.');return;}
  if(act==='remove-media'){if(!confirm('Remove media from this post?'))return;await adminAction('remove_media',id,{},'Media removed.');return;}
  if(act==='dismiss-report'){await adminAction('dismiss_report',id,{},'Report dismissed.');return;}
  if(act==='resolve-report'){if(!confirm('Mark this report as resolved?'))return;await adminAction('resolve_report',id,{},'Report resolved.');return;}
  if(act==='ban-user'){const ok=await confirmSlide('Ban this user?','This suspends the account and is audit-logged.');if(ok)await adminAction('suspend_user',id,{},'Account suspended.');return;}
  if(act==='suspend-user'){const p=adminProfiles.find(x=>x.id===id);if(!p)return;const suspend=!p.is_suspended;const ok=suspend?await confirmSlide('Suspend this account?','This suspends the account and is audit-logged.'):await confirmSlide('Restore this account?','This restores access.');if(ok)await adminAction(suspend?'suspend_user':'restore_user',id,{},suspend?'Account suspended.':'Account restored.');return;}
  if(act==='toggle-flag'){const f=adminFlags.find(x=>x.id===id);const next=!(f?.enabled);const ok=await confirmSlide(`Set ${id} to ${next?'ON':'OFF'}?`,'This changes live site behavior and is audit-logged.');if(ok)await adminAction('toggle_flag',null,{flag_id:id,enabled:next},'Flag updated.');return;}
  if(act==='send-broadcast'){const title=$('#bc-title',host)?.value.trim()||'';const body=$('#bc-body',host)?.value.trim()||'';const aud=$('#bc-audience',host)?.value||'all';if(!title||!body){notice('Add a title and message.','error');return;}const ok=await confirmSlide('Send this broadcast?','This creates in-app notifications and sends Web Push to subscribed devices in the selected audience.');if(ok){const r=await adminAction('create_broadcast',null,{title,body,audience:aud},'Broadcast sent.');const bid=(r&&r.id)||(r&&r[0]&&r[0].id)||null;if(bid&&supabase){try{const {error:perr}=await supabase.functions.invoke('push-broadcast',{body:{broadcast_id:bid}});if(perr)notice('In-app broadcast sent; push fan-out pending: '+perr.message,'error');}catch(e){notice('In-app broadcast sent; push fan-out pending.','error');}}return;}}
  if(act==='create-key'){const name=$('#key-name',host)?.value.trim()||'';if(!name){notice('Add a key name.','error');return;}const ok=await confirmSlide('Create this API key?','The full key will be shown once.');if(!ok)return;const {data,error}=await supabase.rpc('ethiogram_admin_v26_action',{p_action:'create_api_key',p_id:null,p_payload:{name}});if(error){notice(error.message,'error');return;}const full=data?.full_key||'';notice('Key created — copy it now.','success');$('#key-output',host).innerHTML=`<div class="admin-key-output"><code>${escapeHtml(full)}</code><small>Store this now — only its hash is saved.</small></div>`;await fetchAdminData();paintAdmin();return;}
  if(act==='revoke-key'){const ok=await confirmSlide('Revoke this key?','This cannot be undone.');if(ok)await adminAction('revoke_api_key',id,{},'Key revoked.');return;}
  if(act==='save-legal'){const title=document.querySelector(`[data-legal-title="${id}"]`)?.value.trim()||'';const body=document.querySelector(`[data-legal-body="${id}"]`)?.value.trim()||'';if(!title||!body){notice('Title and body are required.','error');return;}await adminAction('update_legal',null,{id,title,body},'Policy saved.');return;}
  if(act==='verify-user'){const p=adminProfiles.find(x=>x.id===id);await adminAction(p?.is_verified?'unverify_user':'verify_user',id,{},'Verification updated.');return;}
  if(act==='set-role'){const sel=document.querySelector(`[data-role-select="${id}"]`);const role=sel?.value||'user';const ok=await confirmSlide(`Set role to ${role}?`,'This grants or removes staff access and is audit-logged.');if(ok)await adminAction('set_role',id,{role},'Role updated.');return;}
  if(act==='revoke-session'){const ok=await confirmSlide('Revoke all sessions?','This signs the person out on all devices.');if(ok)await adminAction('revoke_session',id,{},'Sessions revoked.');return;}
  if(act==='password-reset'){const inp=document.querySelector(`[data-password-reset="${id}"]`);const np=inp?.value||'';if(np.length<8){notice('New password must be at least 8 characters.','error');return;}const ok=await confirmSlide('Reset this password?','The person must sign in with the new password you set.');if(ok)await adminAction('password_reset',id,{new_password:np},'Password reset.');return;}
  if(act==='admin-open-user'){adminView='users';adminSearch='';paintAdmin();openAdminUser(id);return;}
 });
 host.addEventListener('input',async e=>{
  if(e.target.matches('[data-admin-global-input]')){adminGlobalQuery=e.target.value;const cursor=e.target.selectionStart;paintAdmin();const inp=$('.admin-global-row [data-admin-global-input]',host);inp?.focus();inp?.setSelectionRange(cursor,cursor);return;}
  if(e.target.matches('[data-admin-search]')){adminSearch=e.target.value;const cursor=e.target.selectionStart;const which=e.target.closest('.admin-main')?'main':'top';paintAdmin();const inp=which==='main'?$('.admin-main [data-admin-search]',host):$('.admin-topbar [data-admin-search]',host);inp?.focus();inp?.setSelectionRange(cursor,cursor);}
 });
 host.addEventListener('click',async e=>{const r=e.target.closest('[data-admin-range]');if(r){adminRange=Number(r.dataset.adminRange)||7;await fetchAdminData();paintAdmin();}});
}
function ensureAdminGlobalSheet(){
 let d=$('#admin-global-sheet');
 if(!d){d=document.createElement('dialog');d.id='admin-global-sheet';d.className='admin-user-sheet admin-sheet-global';d.innerHTML='<div class="admin-sheet-grabber"></div><button type="button" class="admin-sheet-close" aria-label="Close">×</button><div data-admin-global-content></div>';document.body.appendChild(d);d.querySelector('.admin-sheet-close').addEventListener('click',()=>d.close());}
 return d;
}

function bindAdminSheetDialog(dialog){
 if(!dialog||dialog.dataset.bound)return;dialog.dataset.bound='1';
 dialog.addEventListener('click',async e=>{
   const act=e.target.closest('[data-admin-action]');if(!act)return;
   const a=act.dataset.adminAction,id=act.dataset.id;
   if(a==='open-profile-goto'){dialog.close();openPublicProfile(id);return;}
   if(a==='open-author'){dialog.close();openAdminUser(id);return;}
   if(a==='verify-user'){const pr=adminProfiles.find(x=>x.id===id);await adminAction(pr?.is_verified?'unverify_user':'verify_user',id,{},'Verification updated.');dialog.close();openAdminUser(id);return;}
   if(a==='suspend-user'){const pr=adminProfiles.find(x=>x.id===id);if(!pr)return;const suspend=!pr.is_suspended;const ok=await confirmSlide(suspend?'Suspend this account?':'Restore this account?','This is audit-logged.');if(ok){await adminAction(suspend?'suspend_user':'restore_user',id,{},'Updated.');dialog.close();openAdminUser(id);}return;}
   if(a==='set-role'){const role=dialog.querySelector(`[data-role-select="${id}"]`)?.value||'user';const ok=await confirmSlide(`Set role to ${role}?`,'This is audit-logged.');if(ok){await adminAction('set_role',id,{role},'Role updated.');dialog.close();openAdminUser(id);}return;}
   if(a==='revoke-session'){const ok=await confirmSlide('Revoke all sessions?','Signs the person out everywhere.');if(ok){await adminAction('revoke_session',id,{},'Sessions revoked.');dialog.close();openAdminUser(id);}return;}
   if(a==='password-reset'){const np=dialog.querySelector(`[data-password-reset="${id}"]`)?.value||'';if(np.length<8){notice('New password must be at least 8 characters.','error');return;}const ok=await confirmSlide('Reset this password?','');if(ok){await adminAction('password_reset',id,{new_password:np},'Password reset.');dialog.close();openAdminUser(id);}return;}
   if(a==='hide-post'){const pr=adminPosts.find(x=>x.id===id)||state.posts.find(x=>x.id===id);const hidden=Boolean(pr?.moderation_hidden);if(!confirm(hidden?'Restore this post to the community?':'Hide this post? You can restore it later.'))return;await adminAction(hidden?'restore_post':'hide_post',id,{},hidden?'Post restored.':'Post hidden.');dialog.close();return;}
   if(a==='pin-post'){const pr=adminPosts.find(x=>x.id===id)||state.posts.find(x=>x.id===id);await adminAction(pr?.is_pinned?'unpin_post':'pin_post',id,{},'Updated.');dialog.close();return;}
   if(a==='remove-media'){if(!confirm('Remove media from this post?'))return;await adminAction('remove_media',id,{},'Media removed.');dialog.close();return;}
   if(a==='ban-author'){const ok=await confirmSlide('Ban the author?','This suspends the account and is audit-logged.');if(ok){await adminAction('suspend_user',id,{},'Account suspended.');dialog.close();}return;}
   if(a==='dismiss-report'){await adminAction('dismiss_report',id,{},'Report dismissed.');dialog.close();return;}
 });
}
function openAdminUser(id){
 let p=adminProfiles.find(x=>x.id===id)||state.profiles.get(id)||null;
 const inAdmin=state.screen==='ownerhub';
 let dialog,content;
 if(inAdmin){const host=$('#owner-hub-content');dialog=$('[data-admin-sheet]',host);content=$('[data-admin-sheet-content]',host);}else{dialog=ensureAdminGlobalSheet();content=$('[data-admin-global-content]',dialog);}
 if(!dialog||!content)return;
 if(!p){
   content.innerHTML='<div class="admin-user-detail"><p>Loading member…</p></div>';
   if(!dialog.open)dialog.showModal();
   supabase.from('profiles').select('id,display_name,username,bio,avatar_path,is_suspended,is_verified,role,created_at,last_seen_at').eq('id',id).maybeSingle().then(({data})=>{if(data){adminProfiles.unshift(data);openAdminUser(id);}});
   return;
 }
 adminSheetContext={type:'user',id:p.id};
 const self=p.id===state.user?.id;
 content.innerHTML=`<div class="admin-user-detail"><span class="admin-avatar large">${p.avatar_path?`<img class="admin-avatar-image large" src="${escapeHtml(publicMediaUrl(p.avatar_path))}" alt="">`:escapeHtml(initials(p))}</span><h2>${escapeHtml(p.display_name||'Community member')}${p.is_verified?' ✓':''}</h2><p>@${escapeHtml(p.username||'member')} · joined ${escapeHtml(stamp(p.created_at))}</p><div class="admin-detail-status"><span class="admin-state ${p.is_suspended?'suspended':''}">${p.is_suspended?'Suspended':'Active'}</span><span class="admin-state">${escapeHtml(p.role||'user')}</span></div><div class="admin-detail-note"><strong>Profile metadata</strong><p>${p.is_verified?'Verified':'Not verified'} · Last seen ${p.last_seen_at?escapeHtml(stamp(p.last_seen_at)):'unknown'}</p></div><div class="admin-user-actions">
   <button type="button" class="button button-secondary" data-admin-action="verify-user" data-id="${escapeHtml(p.id)}">${p.is_verified?'Unverify':'Verify'}</button>
   <button type="button" class="button ${p.is_suspended?'button-primary':'button-danger'}" data-admin-action="suspend-user" data-id="${escapeHtml(p.id)}" ${self?'disabled':''}>${p.is_suspended?'Restore account':'Suspend (ban)'}</button>
   <label class="admin-field"><span>Role</span><select data-role-select="${escapeHtml(p.id)}"><option value="user" ${p.role==='user'?'selected':''}>User</option><option value="moderator" ${p.role==='moderator'?'selected':''}>Moderator</option><option value="admin" ${p.role==='admin'?'selected':''}>Admin</option><option value="owner" ${p.role==='owner'?'selected':''}>Owner</option></select></label>
   <button type="button" class="button button-secondary" data-admin-action="set-role" data-id="${escapeHtml(p.id)}">Save role</button>
   <button type="button" class="button button-secondary" data-admin-action="revoke-session" data-id="${escapeHtml(p.id)}">Revoke sessions</button>
   <label class="admin-field"><span>New password (8+ chars)</span><input type="password" data-password-reset="${escapeHtml(p.id)}" autocomplete="off"></label>
   <button type="button" class="button button-secondary" data-admin-action="password-reset" data-id="${escapeHtml(p.id)}">Reset password</button>
   <button type="button" class="button button-secondary" data-admin-action="open-profile-goto" data-id="${escapeHtml(p.id)}">View public profile</button>
 </div></div>`;
 if(!dialog.open)dialog.showModal();
 bindAdminSheetDialog(dialog);
}
function openAdminPost(id){
 let post=adminPosts.find(p=>p.id===id)||state.posts.find(p=>p.id===id)||null;
 const inAdmin=state.screen==='ownerhub';
 let dialog,content;
 if(inAdmin){const host=$('#owner-hub-content');dialog=$('[data-admin-sheet]',host);content=$('[data-admin-sheet-content]',host);}else{dialog=ensureAdminGlobalSheet();content=$('[data-admin-global-content]',dialog);}
 if(!dialog||!content)return;
 if(!post){
   content.innerHTML='<div class="admin-user-detail"><p>Loading post…</p></div>';
   if(!dialog.open)dialog.showModal();
   supabase.from('posts').select('id,author_id,body,media_path,media_type,created_at,moderation_hidden,is_pinned').eq('id',id).maybeSingle().then(({data})=>{if(data){adminPosts.unshift(data);openAdminPost(id);}});
   return;
 }
 adminSheetContext={type:'post',id:post.id};
 const author=profileOf(post.author_id);
 const reports=adminReports.filter(r=>r.target_id===post.id);
 content.innerHTML=`<div class="admin-user-detail"><div class="admin-post-head"><strong>@${escapeHtml(author.username||'member')}</strong><span>${escapeHtml(stamp(post.created_at))}</span><span class="admin-state ${post.moderation_hidden?'suspended':''}">${post.is_pinned?'📌 Pinned':post.moderation_hidden?'Hidden':'Visible'}</span></div><p>${escapeHtml(post.body||'Media-only post')}</p>${post.media_path?mediaMarkup(post):''}<div class="admin-detail-note"><strong>Reports</strong><p>${reports.length} open report${reports.length===1?'':'s'} for this post.</p></div><div class="admin-user-actions">
   <button type="button" class="button ${post.moderation_hidden?'button-primary':'button-secondary'}" data-admin-action="hide-post" data-id="${escapeHtml(post.id)}">${post.moderation_hidden?'Restore post':'Hide post'}</button>
   <button type="button" class="button button-secondary" data-admin-action="pin-post" data-id="${escapeHtml(post.id)}">${post.is_pinned?'Unpin':'Pin to top'}</button>
   <button type="button" class="button button-secondary" data-admin-action="remove-media" data-id="${escapeHtml(post.id)}">Remove media</button>
   <button type="button" class="button button-danger" data-admin-action="ban-author" data-id="${escapeHtml(post.author_id)}">Ban author</button>
   <button type="button" class="button button-secondary" data-admin-action="open-author" data-id="${escapeHtml(post.author_id)}">Open author</button>
   ${reports.map(r=>`<button type="button" class="button button-secondary" data-admin-action="dismiss-report" data-id="${escapeHtml(r.id)}">Dismiss report ${escapeHtml(String(r.id).slice(0,6))}</button>`).join('')}
 </div></div>`;
 if(!dialog.open)dialog.showModal();
 bindAdminSheetDialog(dialog);
}

function syncVisualViewport(){
 const vv=window.visualViewport,root=document.documentElement;
 const height=vv?.height||window.innerHeight;
 const offset=vv?.offsetTop||0;
 const keyboard=Math.max(0,window.innerHeight-(height+offset));
 const active=document.activeElement,typing=Boolean(active&&active.matches('textarea,input')&&active.closest('#compose-form,#message-form,.comment-form,.edit-comment-form'));
 document.body.classList.toggle('keyboard-open',keyboard>120&&typing);
 root.style.setProperty('--visual-viewport-height',`${Math.round(height)}px`);
 root.style.setProperty('--visual-viewport-offset',`${Math.round(offset)}px`);
 root.style.setProperty('--keyboard-inset',`${Math.round(keyboard)}px`);
 requestAnimationFrame(syncMessageLayoutHeight);
}
function syncMessageLayoutHeight(){
 const _fsLayout=$('.messages-layout');
 if(_fsLayout?.classList.contains('has-active-thread')){const _vvH=Math.round(window.visualViewport?.height||window.innerHeight);if(_vvH>180)document.documentElement.style.setProperty('--messages-panel-height',`${_vvH}px`);return;}
 if(window.matchMedia('(min-width: 761px)').matches)return;
 const layout=$('.messages-layout');if(!layout)return;
 const vv=window.visualViewport,bottom=(vv?.offsetTop||0)+(vv?.height||window.innerHeight);
 const nav=$('.mobile-bottom-nav'),navVisible=nav&&getComputedStyle(nav).display!=='none';
 const navHeight=navVisible?nav.getBoundingClientRect().height:0;
 const top=Math.max(0,layout.getBoundingClientRect().top);
 const available=Math.floor(bottom-top-navHeight-8);
 if(available>180)document.documentElement.style.setProperty('--messages-panel-height',`${available}px`);
}
function ensureComposerVisible(field){
 if(!field?.isConnected)return;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  syncMessageLayoutHeight();
  const vv=window.visualViewport,rect=field.getBoundingClientRect();
  const top=vv?.offsetTop||0,bottom=top+(vv?.height||window.innerHeight),margin=12;
  const delta=rect.bottom>bottom-margin?rect.bottom-bottom+margin:rect.top<top+margin?rect.top-top-margin:0;
  if(delta)window.scrollBy({top:delta,behavior:'instant'});
 }));
}

/* v77: FB-standard menu + Settings engine (owner 18:18) — all functional, localStorage/Supabase effective */
function isMenuOpen(){ try{ return document.body.classList.contains('menu-open'); }catch(e){ return false; } }
function openMenu(){ const s=$('#sidebar'), b=$('#menu-button'), bd=$('#menu-backdrop'); if(s) s.classList.add('open'); document.body.classList.add('menu-open'); if(b) b.setAttribute('aria-expanded','true'); if(bd) bd.hidden=false; try{renderSettingsHeader();}catch(e){} }
function closeMenu(){ const s=$('#sidebar'), b=$('#menu-button'), bd=$('#menu-backdrop'); if(s) s.classList.remove('open'); document.body.classList.remove('menu-open'); if(b) b.setAttribute('aria-expanded','false'); if(bd) bd.hidden=true; }
function toggleMenu(){ if(isMenuOpen()) closeMenu(); else openMenu(); }
function lsGet(k, d){ try{ const v=localStorage.getItem(k); return v==null?d:v; }catch(e){ return d; } }
function lsSet(k, v){ try{ localStorage.setItem(k, v); }catch(e){} }
function applyAppearance(){
  try{ const dark = lsGet('ethiogram_dark_mode','0')==='1'; document.body.classList.toggle('dark', dark); const t=$('#appearance-dark'); if(t) t.checked=dark; }catch(e){}
  try{ const fs = lsGet('ethiogram_font_size','normal'); document.body.classList.toggle('font-small', fs==='small'); document.body.classList.toggle('font-large', fs==='large');
    for(const [id,val] of [['#font-small','small'],['#font-normal','normal'],['#font-large','large']]){ const b=$(id); if(b){ b.classList.toggle('active', fs===val); b.setAttribute('aria-pressed', String(fs===val)); } }
  }catch(e){}
}
function setFontSize(v){ lsSet('ethiogram_font_size', v); applyAppearance(); notice(v==='normal'?'Text size: Normal':'Text size: '+(v==='small'?'Small':'Large')+'.','success'); }
function renderSettingsHeader(){
  const name = state.profile?.display_name || (state.user?'Ethiogram member':'Ethiogram');
  const handle = state.profile?.username ? '@'+state.profile.username : '@member';
  const setText = (sel, txt)=>{ try{ const el=$(sel); if(el) el.textContent=txt; }catch(e){} };
  setText('#menu-name', name); setText('#menu-handle', handle);
  setText('#settings-name', name); setText('#settings-handle', handle);
  setText('#settings-lang-summary', appLang==='am'?'አማርኛ':'English');
  setText('#settings-lang-status', appLang==='am'?'አማርኛ':'English');
  try{
    const av = state.profile?.avatar_path && live ? publicMediaUrl(state.profile.avatar_path) : 'icon-192.png';
    for(const sel of ['#menu-avatar','#settings-avatar']){ const el=$(sel); if(el) el.innerHTML='<img src="'+escapeHtml(av)+'" alt="">'; }
  }catch(e){}
  try{ const acc=$('#account-label'); if(acc) acc.textContent = state.profile ? ('@'+state.profile.username+' · '+roleLabel(state.profile.role)) : (signed()?'Signed in':'Not signed in'); }catch(e){}
}
async function renderSettings(){
  renderSettingsHeader();
  try{ const eEl=$('#settings-email'); if(eEl) eEl.textContent = state.user?.email || '—'; }catch(e){}
  try{ const pEl=$('#settings-phone'); if(pEl) pEl.textContent = state.user?.phone || (state.user?.user_metadata?.phone) || '—'; }catch(e){}
  try{
    const pv=$('#privacy-post-visibility'); if(pv) pv.value = lsGet('ethiogram_post_visibility','public');
    const sv=$('#privacy-story-viewers'); if(sv) sv.value = lsGet('ethiogram_story_viewers','everyone');
    const mw=$('#privacy-message-who'); if(mw) mw.value = lsGet('ethiogram_message_who','everyone');
  }catch(e){}
  try{
    const map={'#notify-calls':'ethiogram_notify_calls','#notify-messages':'ethiogram_notify_messages','#notify-stories':'ethiogram_notify_stories','#notify-social':'ethiogram_notify_social'};
    for(const [sel,key] of Object.entries(map)){ const el=$(sel); if(el) el.checked = lsGet(key,'1')==='1'; }
  }catch(e){}
  try{
    const en=$('#settings-lang-en'), am=$('#settings-lang-am');
    if(en){ en.classList.toggle('active', appLang!=='am'); en.setAttribute('aria-pressed', String(appLang!=='am')); }
    if(am){ am.classList.toggle('active', appLang==='am'); am.setAttribute('aria-pressed', String(appLang==='am')); }
  }catch(e){}
  applyAppearance();
  try{ renderSettingsBlocked(); }catch(e){}
  try{ await checkTelegramStatus(); }catch(e){}
  try{ await pushStatusUpdate(); }catch(e){}
  try{ const st=$('#settings-push-status'); if(st&&!st.textContent) st.textContent=''; }catch(e){}
}
function renderSettingsBlocked(){
  const el=$('#settings-blocked-list'); if(!el) return;
  if(!signed()){ el.innerHTML='<div class="empty-state">Sign in to see blocked users.</div>'; return; }
  if(!state.blocked || state.blocked.size===0){ el.innerHTML='<div class="empty-state"><strong>No blocked users</strong>You have not blocked anyone.</div>'; return; }
  el.innerHTML=[...state.blocked].map(id=>{ const p=profileOf(id); return '<div class="stack-row"><span class="avatar">'+escapeHtml(initials(p))+'</span><div class="row-main"><strong>'+escapeHtml(p.display_name||p.username||'Member')+'</strong><p>@'+escapeHtml(p.username||'member')+'</p></div><button type="button" class="text-button" data-action="unblock" data-id="'+escapeHtml(id)+'">Unblock</button></div>'; }).join('');
}
async function checkTelegramStatus(){
  const el=$('#settings-telegram-status'); const sum=$('#settings-telegram-summary'); if(!el) return;
  const flagged = lsGet('ethiogram_telegram_linked','')==='1';
  let linked = flagged;
  if(live && state.user){
    try{
      const {error} = await supabase.from('telegram_links').select('phone').eq('user_id', state.user.id).limit(1);
      if(!error) linked = true;
    }catch(e){}
    try{
      const {data} = await supabase.from('profiles').select('phone').eq('id', state.user.id).maybeSingle();
      if(data && data.phone) linked = linked || flagged;
    }catch(e){}
  }
  el.textContent = linked ? 'Linked — free codes go to Telegram' : 'Not linked yet — tap Connect Telegram';
  if(sum) sum.textContent = linked ? 'Linked' : 'Free codes via Telegram';
}
function downloadMyData(){
  try{
    const mine = state.posts ? state.posts.filter(p=>p.author_id===state.user?.id) : [];
    const payload = { exported_at: new Date().toISOString(), profile: state.profile||null, my_posts: mine, following: [...(state.following||[])], blocked: [...(state.blocked||[])] };
    const blob = new Blob([JSON.stringify(payload,null,2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='ethiogram-my-data.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url), 1000);
    notice('Your data download started.','success');
  }catch(e){ notice('Could not prepare your data download.','error'); }
}
async function settingsChangePassword(){
  if(!signed()){ notice('Sign in first.','error'); try{ $('#auth-dialog')?.showModal(); }catch(e){} return; }
  notice('Check your email for a password-reset link. If you use phone sign-in, use the phone reset code instead.','success');
  try{
    const email = state.user?.email || '';
    if(live && email){
      const redirectTo = new URL('/?reset-password=1', location.origin).toString();
      await supabase.auth.resetPasswordForEmail(email, {redirectTo});
    }
  }catch(e){ console.warn('settings reset email', e); }
}
async function settingsTelegramReconnect(){
  closeMenu();
  try{ const d=$('#auth-dialog'); if(d && !d.open) d.showModal(); }catch(e){}
  try{ setAuthMethod('phone'); }catch(e){}
  try{ const ph=$('#auth-phone'); if(ph){ ph.focus({preventScroll:true}); ph.scrollIntoView({block:'nearest'}); } }catch(e){}
}
function settingsBack(){
  if(state.screen!=='settings'){ nav('settings'); return; }
  try{ if(history.state && history.state.ethiogramAppRoute && history.length>1){ history.back(); return; } }catch(e){}
  nav(state.settingsReturnScreen||'feed');
}
function bindSettings(){
  const bind = (sel, ev, fn)=>{ try{ const el=$(sel); if(el) el.addEventListener(ev, fn); }catch(e){} };
  bind('#privacy-post-visibility','change',e=>{ lsSet('ethiogram_post_visibility', e.target.value); notice('Post visibility saved. Applies to new posts.','success'); });
  bind('#privacy-story-viewers','change',e=>{ lsSet('ethiogram_story_viewers', e.target.value); notice('Story viewers saved.','success'); });
  bind('#privacy-message-who','change',e=>{ lsSet('ethiogram_message_who', e.target.value); notice('Who can message you saved.','success'); });
  const notifyMap={'#notify-calls':'ethiogram_notify_calls','#notify-messages':'ethiogram_notify_messages','#notify-stories':'ethiogram_notify_stories','#notify-social':'ethiogram_notify_social'};
  for(const [sel,key] of Object.entries(notifyMap)){ bind(sel,'change',e=>{ lsSet(key, e.target.checked?'1':'0'); notice('Notification preference saved.','success'); }); }
  bind('#appearance-dark','change',e=>{ lsSet('ethiogram_dark_mode', e.target.checked?'1':'0'); applyAppearance(); notice(e.target.checked?'Dark mode on.':'Dark mode off.','success'); });
  bind('#font-small','click',()=>setFontSize('small'));
  bind('#font-normal','click',()=>setFontSize('normal'));
  bind('#font-large','click',()=>setFontSize('large'));
  bind('#settings-lang-en','click',()=>setAppLang('en'));
  bind('#settings-lang-am','click',()=>setAppLang('am'));
  bind('#settings-push-toggle','click',async()=>{ const sub=await getPushSubscription().catch(()=>null); if(sub) await disablePush(); else await enablePush(); await pushStatusUpdate(); });
  bind('#settings-push-test','click',async()=>{ await testPush(); });
}

function bind(){
 $$('.nav-item').forEach(b=>b.addEventListener('click',()=>{const view=b.dataset.view;if(view==='messages'){if(state.dmPeerId)stopConversationLive(true);state.dmPeerId=null;}nav(view);}));
 on('#menu-button','click',()=>{try{toggleMenu();}catch(e){}});
 $$('[data-menu-close]').forEach(b=>b.addEventListener('click',()=>{try{closeMenu();}catch(e){}}));
 try{const bd=$('#menu-backdrop'); if(bd) bd.addEventListener('click',()=>{try{closeMenu();}catch(e){}});}catch(e){}
 try{document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('menu-open')){try{closeMenu();}catch(err){}}});}catch(e){}
 bindSettings();
 on('#header-search-form','submit',e=>{e.preventDefault();const q=$('#header-search-input').value.trim();nav('discover');$('#people-search').value=q;renderPeople();$('#people-search').focus({preventScroll:true});});
 on('#auth-open','click',()=>$('#auth-dialog').showModal());
 on('#auth-forgot','click',requestPasswordReset);
 on('#auth-method-phone','click',()=>{setAuthMethod('phone');});
 on('#auth-method-email','click',()=>{setAuthMethod('email');});
 on('#phone-reset-link','click',()=>{setAuthMethod('phone');state.phoneResetArmed=true;setAuthMethod('phone');try{$('#auth-phone')?.focus();}catch(e){}});
on('#auth-telegram-btn','click',async()=>{ await sendPhoneOtp(undefined,'telegram'); });
 on('#otp-resend','click',()=>{resendPhoneOtp();});
 on('#otp-change-number','click',()=>{state.authStep='form';state.phoneOtp.attempts=0;setAuthMethod('phone');try{$('#auth-phone')?.focus();}catch(e){}});
 $$('.otp-box').forEach(b=>{b.addEventListener('input',handleOtpInput);b.addEventListener('keydown',handleOtpKeydown);b.addEventListener('paste',handleOtpPaste);});
 on('#auth-phone','keydown',e=>{if(e.key==='Enter'&&state.authMethod==='phone'&&state.authStep==='form'){e.preventDefault();const s=$('#auth-submit');if(s&&!s.disabled)s.click();}});
 on('#password-reset-form','submit',submitPasswordReset);
 on('#signout-button','click',async()=>{ try{ if(live){ await Promise.race([supabase.auth.signOut(),new Promise(r=>setTimeout(r,8000))]).catch(()=>{}); } else { state.demo.profile=null; state.user=null; state.profile=null; saveDemo(); await refresh(); } }catch(e){} try{ clearSavedPassword(); sessionStorage.removeItem(authStorageKey); }catch(e){} state.user=null; state.profile=null; renderAuth(); try{ const d=document.getElementById('auth-dialog'); if(d&&!d.open) d.showModal(); }catch(e){} try{ const pw=document.getElementById('auth-password'); if(pw) pw.value=''; prefillRememberedCredentials(); }catch(e){} try{clearPhoneState(true);state.authStep='form';state.phoneResetArmed=false;setAuthMethod('email');}catch(e){} notice('Signed out. Saved password cleared.','success'); });
 /* v66: initialise the Phone/Email switch once (email stays the default) */
 try{setAuthMethod('email');}catch(e){}
 on('#auth-toggle','click',()=>{state.authMode=state.authMode==='signin'?'signup':'signin';state.phoneResetArmed=false;state.authStep='form';$('#signup-fields').hidden=state.authMode!=='signup';$('#auth-title').textContent=state.authMode==='signup'?'Create your account':'Welcome back';$('#auth-toggle').textContent=state.authMode==='signup'?'I already have an account':'Create an account instead';$('#auth-password').autocomplete=state.authMode==='signup'?'new-password':'current-password';clearAuthFeedback();setAuthMethod(state.authMethod||'email');});
 on('#auth-form','submit',authSubmit);
 on('#auth-retry','click',()=>{ clearAuthFeedback(); try{ const pw=document.getElementById('auth-password'); if(pw) pw.focus(); }catch(e){} });
 document.addEventListener('focusin',e=>{ try{ const d=document.getElementById('auth-dialog'); if(d&&d.open&&(e.target.id==='auth-email'||e.target.id==='auth-password')){ setTimeout(()=>{ try{ const b=document.getElementById('auth-submit'); if(b) b.scrollIntoView({block:'nearest',behavior:'smooth'}); }catch(err){} },350); } }catch(err){} });
 on('#remember-signin','change',e=>{try{if(e.target.checked){localStorage.setItem(rememberSignInKey,'true');const em=$('#auth-email')?.value?.trim(); if(em)localStorage.setItem(savedEmailKey,em);}else{localStorage.removeItem(rememberSignInKey);clearSavedCredentials();}}catch{} });
 on('#post-media','change',()=>{const f=$('#post-media').files[0],box=$('#post-media-preview');if(!f){box.hidden=true;$('#post-media-name').textContent='';$('#post-media-label').setAttribute('aria-label','Add photo or video');$('#post-media-label').title='Add photo or video';return;}$('#post-media-name').textContent=f.name;$('#post-media-label').setAttribute('aria-label','Change photo or video');$('#post-media-label').title='Change photo or video';previewFile(f,$('#post-preview-frame'),'post');});
 on('#profile-avatar-file','change',()=>{const f=$('#profile-avatar-file').files[0];if(!f)return;previewFile(f,$('#profile-avatar-preview'),'avatar');$('#avatar-file-label').textContent='Change profile photo';$('#remove-avatar-photo').hidden=false;});
 on('#compose-form','submit',createPost);
try{const _mf=$('#market-create-form');if(_mf)_mf.addEventListener('submit',async(e)=>{e.preventDefault();if(!guard())return;const t=($('#market-title')?.value||'').trim();const p=Number($('#market-price')?.value||0);if(!t||!(p>0)){notice('Add a title and a price in ETB.','error');return;}let photo=null;const f=$('#market-photo')?.files[0];if(f){try{photo=live&&supabase?publicMediaUrl(await uploadPublicMedia(f,'post')):await compressCoverDataUrl(f);}catch(e){photo=null;}}
  const item={id:'m_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),seller_id:state.user.id,title:t,price:p,loc:($('#market-loc')?.value||'').trim(),desc:($('#market-desc')?.value||'').trim(),photo,sold:false,createdAt:new Date().toISOString()};
  const list=loadMarket();list.unshift(item);saveMarket(list);_mf.reset();marketPhotoData=null;$('#market-photo-name').textContent='';notice('Item listed. Buyers can message you.','success');renderMarketplace();});}catch(e){}
try{const _mp=$('#market-photo');if(_mp)_mp.addEventListener('change',()=>{const n=$('#market-photo-name');if(n)n.textContent=_mp.files[0]?_mp.files[0].name:'';});}catch(e){}
try{const _ms=$('#market-search');if(_ms)_ms.addEventListener('input',debounce(renderMarketplace,200));}catch(e){}
try{const _ef=$('#event-create-form');if(_ef)_ef.addEventListener('submit',async(e)=>{e.preventDefault();if(!guard())return;const t=($('#event-title')?.value||'').trim();const w=$('#event-when')?.value;if(!t||!w){notice('Add a title and date/time.','error');return;}const list=loadEvents();list.push({id:'e_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),host_id:state.user.id,title:t,when:w,loc:($('#event-loc')?.value||'').trim(),rsvps:{[state.user.id]:'going'},createdAt:new Date().toISOString()});saveEvents(list);_ef.reset();notice('Event created. Find it in Discover and Events.','success');renderEvents();});}catch(e){}
try{const _ls=$('#live-start');if(_ls)_ls.addEventListener('click',startLive);}catch(e){}
try{const _fwd=document.getElementById('call-forward-save');if(_fwd)_fwd.addEventListener('click',()=>{ const s=loadCallSettings(); s.forwardMode=document.getElementById('call-forward-mode').value||'off'; s.forwardTo=document.getElementById('call-forward-user')?.value||''; saveCallSettings(s); notice('Forwarding saved ('+s.forwardMode+').','success'); });}catch(e){}
try{const _rel=document.getElementById('call-relay-save');if(_rel)_rel.addEventListener('click',()=>{ const s=loadCallSettings(); s.relayMode=document.getElementById('call-relay-mode').value||'auto'; saveCallSettings(s); notice('Connection mode saved: '+s.relayMode+'. Applies to the next call.','success'); });}catch(e){}
try{const _ct=document.getElementById('call-captions-toggle');if(_ct)_ct.addEventListener('change',()=>{ const s=loadCallSettings(); s.captions=_ct.checked; saveCallSettings(s); notice(_ct.checked?'Captions will start during calls.':'Captions off.','success'); });}catch(e){}
try{const _fm=document.getElementById('call-forward-mode');if(_fm)_fm.addEventListener('change',()=>{ const ur=document.getElementById('call-forward-user-row'); if(ur) ur.hidden=(_fm.value!=='user'); });}catch(e){}
try{const _le=$('#live-end');if(_le)_le.addEventListener('click',()=>stopLive(true));}catch(e){}
try{const _gcf=$('#group-create-form');if(_gcf)_gcf.addEventListener('submit',async(e)=>{e.preventDefault();if(!guard())return;const nm=($('#group-name')?.value||'').trim();if(!nm){notice('Name your group first.','error');return;}const gs=loadGroups(state.user.id);const g={id:'g_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),name:nm,desc:($('#group-desc')?.value||'').trim(),members:[state.user.id],posts:[],createdBy:state.user.id,createdAt:new Date().toISOString()};gs.push(g);saveGroups(state.user.id,gs);$('#group-name').value='';$('#group-desc').value='';notice('Group created. Open it to add people and post.','success');renderGroups();});}catch(e){}
try{const _ct=$('#post-text');if(_ct){_ct.addEventListener('input',()=>composerSync());_ct.addEventListener('focus',()=>{const f=$('#compose-form');if(f)f.classList.add('composer-active');composerSync();});_ct.addEventListener('blur',()=>setTimeout(()=>composerSync(),0));}}catch(e){}try{const _fb=$('#compose-feel-btn');if(_fb)_fb.addEventListener('click',()=>{const p=$('#feeling-picker');if(!p)return;p.hidden=!p.hidden;if(!p.hidden){const row=p.querySelector('.feeling-row');if(row&&!row.children.length){const FEEL=[['😊','happy'],['🙏','grateful'],['😍','in love'],['🎉','celebrating'],['💪','motivated'],['😮','amazed'],['😢','sad'],['🏥','on duty'],['🎓','studying'],['🥳','excited']];row.innerHTML=FEEL.map(f=>`<button type="button" class="feeling-chip" data-feeling="${f[1]}" data-emoji="${f[0]}" aria-label="Feeling ${f[1]}">${f[0]} ${f[1]}</button>`).join('');if(!row.dataset.bound){row.dataset.bound='1';row.addEventListener('click',e=>{const b=e.target.closest('[data-feeling]');if(!b)return;state.feeling=b.dataset.emoji+' feeling '+b.dataset.feeling;const lbl=$('#compose-feel-btn .compose-media-btn, #compose-feel-btn');if(_fb)_fb.innerHTML='<span aria-hidden="true">'+b.dataset.emoji+'</span><span>'+b.dataset.feeling+'</span>';p.hidden=true;try{composerSync();}catch(err){}});}}if(!p.hidden){const _t2=$('#post-text');if(_t2)_t2.focus();}}const f2=$('#compose-form');if(f2)f2.classList.add('composer-active');try{composerSync();}catch(e){}});}catch(e){}try{const _pm=$('#post-media');if(_pm)_pm.addEventListener('change',()=>composerSync());composerSync();}catch(e){}
 on('#profile-form','submit',saveProfile);
try{document.addEventListener('change',async(e)=>{if(e.target&&e.target.id==='profile-cover-file'&&e.target.files[0]){const u=await compressCoverDataUrl(e.target.files[0]);const p=$('#profile-cover-preview');if(p&&u)p.innerHTML=('<img src="'+u+'" alt="Cover preview">');state._pendingCover=u;}});}catch(e){}
 on('#people-search','input',debounce(()=>{state.discoverQuery=$('#people-search')?.value||'';renderDiscover();},150));
 $$('.tab').forEach(b=>b.addEventListener('click',()=>{$$('.tab').forEach(x=>x.classList.toggle('active',x===b));state.feedMode=b.dataset.feed;renderFeed();}));
 on('#refresh-reports','click',renderModeration);
 on('#report-form','submit',submitReport);
 on('#refresh-messages','click',renderMessages);
 on('#refresh-notifications','click',renderNotifications);
try{ const _43=document.getElementById('voice-search-btn'); if(_43) _43.addEventListener('click',voiceSearch); }catch(e){}
try{ const _ps=document.getElementById('people-search'); if(_ps){_ps.addEventListener('change',()=>{const v=_ps.value.trim();if(v){state.discoverQuery=v;pushRecent(v);renderDiscover();}});_ps.addEventListener('input',()=>{state.discoverQuery=_ps.value.trim();renderDiscover();});} }catch(e){}
try{ document.querySelectorAll('.discover-filter').forEach(b=>b.addEventListener('click',()=>{discoverFilter=b.dataset.filter||'all';document.querySelectorAll('.discover-filter').forEach(x=>x.classList.toggle('active',x===b));applyDiscoverFilters();renderDiscover();})); }catch(e){}
try{ const _tp=document.getElementById('toggle-poll'); if(_tp)_tp.addEventListener('click',()=>{const p=document.getElementById('poll-builder');if(p)p.hidden=!p.hidden;}); }catch(e){}
try{ const _tl=document.getElementById('toggle-loc'); if(_tl)_tl.addEventListener('click',()=>{const p=document.getElementById('composer-location');if(p)p.hidden=!p.hidden;if(p&&!p.hidden)p.focus();}); }catch(e){}
try{ const _tt=document.getElementById('toggle-tag'); if(_tt)_tt.addEventListener('click',()=>{const p=document.getElementById('composer-tag');if(p)p.hidden=!p.hidden;if(p&&!p.hidden)p.focus();}); }catch(e){}
try{ const _sc=document.getElementById('share-copy-link'); if(_sc)_sc.addEventListener('click',copyShareLink); }catch(e){}
try{ const _sn=document.getElementById('share-native'); if(_sn)_sn.addEventListener('click',nativeShare); }catch(e){}
try{ const _sx=document.getElementById('share-close'); if(_sx)_sx.addEventListener('click',()=>{const d=document.getElementById('share-dialog');try{d&&d.close();}catch(e){d&&d.removeAttribute('open');}}); }catch(e){}
try{ const _ff=document.getElementById('feedback-form'); if(_ff)_ff.addEventListener('submit',e=>{e.preventDefault();sendFeedback(document.getElementById('feedback-kind').value,document.getElementById('feedback-text').value);const d=document.getElementById('feedback-dialog');try{d&&d.close();}catch(err){d&&d.removeAttribute('open');}}); }catch(e){}
try{ addEventListener('DOMContentLoaded',()=>{renderRecent();renderTopicBar();applyFrame();bindShake();}); }catch(e){}
try{ document.querySelectorAll('#avatar-frame-select, #profile-birthday'); }catch(e){}
try{ const _rd=document.getElementById('refresh-discover'); if(_rd) _rd.addEventListener('click',()=>pullRefresh('discover')); }catch(e){}
try{ addEventListener('DOMContentLoaded',()=>{ bindPullRefresh(); applyPageSettings(); maybeShowOnboarding(); }); }catch(e){}
try{ const _ac=document.getElementById('appearance-contrast'); if(_ac) _ac.addEventListener('change',()=>{ const s=loadPageSettings(); s.contrast=_ac.checked; savePageSettings(s); applyPageSettings(); notice(_ac.checked?'High contrast on.':'High contrast off.','success'); haptic(8); }); }catch(e){}
try{ const _ah=document.getElementById('appearance-haptic'); if(_ah) _ah.addEventListener('change',()=>{ const s=loadPageSettings(); s.haptic=_ah.checked; savePageSettings(s); notice(_ah.checked?'Haptic on.':'Haptic off.','success'); if(_ah.checked) haptic(12); }); }catch(e){}
try{ const _os=document.getElementById('onboarding-skip'); if(_os) _os.addEventListener('click',()=>{ closeOnboarding(); }); }catch(e){}
try{ const _on=document.getElementById('onboarding-next'); if(_on) _on.addEventListener('click',()=>{ onboardStep++; haptic(10); if(onboardStep>=ONBOARD_STEPS.length) closeOnboarding(); else renderOnboardingStep(); }); }catch(e){}
try{ document.querySelectorAll('.onboarding-dot').forEach(d=>d.addEventListener('click',()=>{ onboardStep=parseInt(d.dataset.step,10)||0; haptic(8); renderOnboardingStep(); })); }catch(e){}
try{ const _or=document.getElementById('onboarding-replay'); if(_or) _or.addEventListener('click',()=>{ try{localStorage.removeItem(onboardKey());}catch(e){} showOnboarding(); }); }catch(e){}
try{ const _od=document.getElementById('onboarding-dialog'); if(_od) _od.addEventListener('click',(e)=>{ if(e.target===_od) closeOnboarding(); }); }catch(e){}on('#notif-mark-all','click',markAllNotificationsRead);on('#notif-clear','click',clearNotifications);
 on('#message-search','input',debounce(e=>{state.dmQuery=e.target.value||'';renderInbox();},150));
 on('#message-form','submit',sendDirectMessage);
 on('#message-text','input',handleTypingInput);
 on('#message-list','scroll',rememberMessageScroll,{passive:true});
 window.addEventListener('resize',syncVisualViewport);
 window.visualViewport?.addEventListener('resize',syncVisualViewport);
 window.visualViewport?.addEventListener('scroll',syncVisualViewport);
 document.addEventListener('focusin',e=>{if(e.target.matches('textarea,input')&&e.target.closest('#compose-form,#message-form,.comment-form,.edit-comment-form')){syncVisualViewport();ensureComposerVisible(e.target);}});
 document.addEventListener('focusout',()=>requestAnimationFrame(syncVisualViewport));
 syncVisualViewport();
 on('#record-voice','click',toggleVoiceRecording);
/* v69-voice-hold: hold-to-record (pointer hold) + tap fallback; native failure falls back to web */try{(function(){const b=document.getElementById('record-voice');if(!b||b.__ethiogramHold)return;b.__ethiogramHold=true;b.style.touchAction='none';b.addEventListener('contextmenu',function(e){try{e.preventDefault();}catch(_e){}});b.addEventListener('pointerdown',function(){try{window.__ethiogramHoldStart=Date.now();}catch(_e){}});b.addEventListener('pointerup',function(){try{window.__ethiogramHoldStart=0;}catch(_e){}});b.addEventListener('pointercancel',function(){try{window.__ethiogramHoldStart=0;}catch(_e){}});})();}catch(e){}
 on('#send-voice','click',sendVoiceMessage);
 on('#discard-voice','click',discardVoiceRecording);
 document.body.addEventListener('click',handleClick);
document.addEventListener('click', e=>{ const sp=e.target.closest&&e.target.closest('[data-voice-speed]'); if(sp){ const aud=sp.closest('.message-bubble')?.querySelector('audio'); if(aud) setVoiceSpeed(aud, parseFloat(sp.dataset.voiceSpeed)); return;} const tr=e.target.closest&&e.target.closest('[data-voice-transcript]'); if(tr){ const aud=tr.closest('.message-bubble')?.querySelector('audio'); if(aud) toggleVoiceTranscript(aud); return; } const bub=e.target.closest&&e.target.closest('.message-bubble'); if(bub&&bub.dataset.mid){ bub.dataset.mid=bub.dataset.mid||''; } if(e.target.closest&&e.target.closest('.message-bubble')){ /* click to select if already selected mode */ if(chatSelected.size>0){ const mid=e.target.closest('.message-bubble').dataset.mid; if(mid){ toggleMsgSelect(mid); return; } } } });
 on('#photo-viewer-close','click',closePhotoViewer);
 on('#photo-viewer','close',()=>{if(state.photoReturnFocus?.isConnected)state.photoReturnFocus.focus();state.photoReturnFocus=null;});
 on('#photo-viewer','cancel',e=>{e.preventDefault();closePhotoViewer();});
 const photoStage=$('#photo-stage'),photoPointers=new Map();let pinchStart=null,panStart=null;
 const distanceBetween=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
 photoStage?.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();photoStage.setPointerCapture(e.pointerId);photoPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(photoPointers.size===2){const [a,b]=[...photoPointers.values()];pinchStart={distance:distanceBetween(a,b),zoom:state.photoZoom,panX:state.photoPanX,panY:state.photoPanY,midX:(a.x+b.x)/2,midY:(a.y+b.y)/2};panStart=null;}else if(photoPointers.size===1){panStart={x:e.clientX,y:e.clientY,panX:state.photoPanX,panY:state.photoPanY};pinchStart=null;}},{passive:false});
 photoStage?.addEventListener('pointermove',e=>{if(!photoPointers.has(e.pointerId))return;e.preventDefault();photoPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(photoPointers.size>=2&&pinchStart){const [a,b]=[...photoPointers.values()],dist=distanceBetween(a,b);if(dist>0)setPhotoZoom(pinchStart.zoom*dist/pinchStart.distance);state.photoPanX=pinchStart.panX+(a.x+b.x)/2-pinchStart.midX;state.photoPanY=pinchStart.panY+(a.y+b.y)/2-pinchStart.midY;applyPhotoTransform();}else if(photoPointers.size===1&&panStart&&state.photoZoom>1){state.photoPanX=panStart.panX+e.clientX-panStart.x;state.photoPanY=panStart.panY+e.clientY-panStart.y;applyPhotoTransform();}},{passive:false});
 const endPhotoPointer=e=>{if(!photoPointers.has(e.pointerId))return;photoPointers.delete(e.pointerId);if(photoStage.hasPointerCapture(e.pointerId))photoStage.releasePointerCapture(e.pointerId);pinchStart=null;const remaining=[...photoPointers.values()][0];panStart=remaining?{x:remaining.x,y:remaining.y,panX:state.photoPanX,panY:state.photoPanY}:null;};
 photoStage?.addEventListener('pointerup',endPhotoPointer);photoStage?.addEventListener('pointercancel',endPhotoPointer);photoStage?.addEventListener('lostpointercapture',endPhotoPointer);

 document.body.addEventListener('submit',e=>{if(e.target.matches('.comment-form')){e.preventDefault();addComment(e.target);}else if(e.target.matches('.edit-comment-form')){e.preventDefault();editComment(e.target);}});
}
function authFeedback(message, kind='error'){
 const feedback=$('#auth-feedback');
 if(!feedback)return;
 feedback.textContent=message;
 feedback.className=`auth-feedback ${kind}`;
 feedback.hidden=false;
 const retryBtn=document.getElementById('auth-retry'); if(retryBtn) retryBtn.hidden=(kind!=='error');
}
function clearAuthFeedback(){const feedback=$('#auth-feedback');if(feedback){feedback.textContent='';feedback.hidden=true;feedback.className='auth-feedback';}const retryBtn=document.getElementById('auth-retry');if(retryBtn)retryBtn.hidden=true;}
async function requestPasswordReset(){
 if(state.authMethod==='phone'){ await sendPhoneOtp('reset'); return; }
 if(state.authStep==='otp'){ setAuthMethod('email'); return; }
 const email=$('#auth-email').value.trim();
 if(!email){authFeedback('Enter your account email first, or switch to Phone to reset by SMS code.');$('#auth-email').focus();return;}
 if(!live){authFeedback('Password reset is available for connected Ethiogram accounts only.');return;}
 const button=$('#auth-forgot');button.disabled=true;clearAuthFeedback();
 try{
  const redirectTo=new URL('/?reset-password=1',location.origin).toString();
  const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo});
  if(error)throw error;
  authFeedback('If an account matches that email, a password-reset link has been sent.','success');
 }catch(err){console.error('Ethiogram password-reset request failed:',err);authFeedback(err?.message||'Could not request a reset. Please try again.');}
 finally{button.disabled=false;}
}
function passwordResetFeedback(message,kind='error'){
 const feedback=$('#password-reset-feedback');if(!feedback)return;
 feedback.textContent=message;feedback.className=`auth-feedback ${kind}`;feedback.hidden=false;
}
async function submitPasswordReset(e){
 e.preventDefault();
 const password=$('#reset-password').value,confirmation=$('#reset-password-confirm').value;
 if(password.length<8){passwordResetFeedback('Use at least 8 characters.');return;}
 if(password!==confirmation){passwordResetFeedback('The passwords do not match.');$('#reset-password-confirm').focus();return;}
 if(!live||!state.user||!state.recoverySessionReady){passwordResetFeedback('This reset needs an active verified session. For email, open the newest link in this browser. For phone, verify the SMS code here, then keep the page open while choosing a new password.');return;}
 const form=$('#password-reset-form'),button=$('#password-reset-submit');
 button.disabled=true;form.setAttribute('aria-busy','true');button.textContent='Saving password…';
 try{
  const {data:{session},error:sessionError}=await supabase.auth.getSession();
  if(sessionError)throw sessionError;
  if(!session?.user||session.user.id!==state.user.id||!state.recoverySessionReady){
    state.recoverySessionReady=false;
    setRecoveryMarker(false);
    throw new Error('recovery_session_missing');
  }
  const {error}=await supabase.auth.updateUser({password});
  if(error)throw error;
  state.recoverySessionReady=false;
  setRecoveryMarker(false);
  $('#password-reset-dialog').close();
  history.replaceState(null,'',location.pathname);
  notice('Your password has been reset. You are signed in.','success');
 }catch(err){
  console.error('Ethiogram password update failed:',err);
  const code=String(err?.code||'').toLowerCase(),message=String(err?.message||'').toLowerCase();
  const missingSession=code==='recovery_session_missing'||code==='session_not_found'||message.includes('recovery_session_missing')||message.includes('session_not_found')||message.includes('session not found')||message.includes('auth session missing');
  passwordResetFeedback(missingSession?'The reset session is missing, so your password was not changed. Request one fresh code or link, verify it in this browser, and keep that page open while saving.':(err?.message||'Could not update the password. Check your connection and try again.'));
 }finally{button.disabled=false;form.removeAttribute('aria-busy');button.textContent='Save new password';}
}

/* ===== v70 phone OTP helpers — v70-gateway (otp-send, otp-verify, sms_queue, gateway-claim) =====
   v70-gateway: own SMS gateway on Ethio Telecom SIM (spare phone). No Twilio.
   Send code -> POST /functions/v1/otp-send (creates 6-digit code, hashes it,
   queues in sms_queue). The spare-phone Gateway APK polls gateway-claim
   every 5s, sends via Ethio Telecom SIM, reports via gateway-report.
   Verify code -> POST /functions/v1/otp-verify (constant-time compare,
   5 min expiry, 5 attempts, single use) returns a magiclink token_hash;
   client exchanges it with verifyOtp({token_hash, type:'magiclink'}) for a
   normal session (same sessionStorage store as email). The OTP plaintext
   is never logged and never returned by otp-send/otp-verify. All phone
   errors are generic (no user enumeration). If the gateway is offline
   the code stays queued and the UI says so — no fake success.
   Cost = Ethio Telecom airtime only (~1 ETB/code, ~$0.00617 at 162 ETB/$)
   + spare phone electricity/SIM; sms_usage (v66 table, upgraded in
   v70-sms-gateway.sql) records it for the 50% margin later. OTP stays free.
*/
const SMS_PROVIDER_COST_USD = 0.00617; // v70-gateway: Ethio Telecom airtime ~1 ETB @162 ETB/$ (was Twilio $0.3425 in v66)
const SMS_GATEWAY_COST_BIRR = 1.0; // v70-gateway mirror in ETB for admin margin math
const V70_GATEWAY_MARKER = 'v70-gateway sms_queue gateway-claim otp-send otp-verify';
const V72_TELEGRAM_MARKER = 'v73-telegram telegram-otp-send telegram-webhook ethiogram_verification_bot';
const TELEGRAM_BOT_USERNAME = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.TELEGRAM_BOT_USERNAME) || 'ethiogram_verification_bot'; // live-check markers (Edge: sms_queue, gateway-claim)
function normalizePhone(raw){
  let s = String(raw||'').trim().replace(/[\s\-\(\)\.]/g,'');
  if(!s) return null;
  if(s.startsWith('00')) s = '+' + s.slice(2);
  if(s.startsWith('+')){
    if(/^\+[1-9]\d{7,14}$/.test(s)) return s;
    return null;
  }
  if(!/^\d+$/.test(s)) return null;
  // Ethiopian defaults first (the app's core audience).
  if(/^0\d{9}$/.test(s)) return '+251' + s.slice(1);
  if(/^9\d{8}$/.test(s)||/^7\d{8}$/.test(s)) return '+251' + s;
  if(/^251\d{9}$/.test(s)) return '+' + s;
  // Other numbers must carry a country code with +.
  return null;
}
function phonePurpose(){
  if(state.phoneResetArmed) return 'reset';
  return state.authMode==='signup' ? 'signup' : 'signin';
}
async function logSmsUsage(purpose, phone, userId){
  // v70-gateway: otp-send Edge already inserts the sms_usage row at send time
  // (service_role) and otp-verify stamps user_id on success. No client insert
  // here — that would double-count. sms_queue is the live queue; sms_usage is cost only.
  return;
}
function clearOtpBoxes(){ try{ $$('.otp-box').forEach(b=>{ b.value=''; }); }catch(e){} }
function otpCode(){ return $$('.otp-box').map(b=>String(b.value||'')).join(''); }
function setAuthMethod(method){
  state.authMethod = (method==='phone') ? 'phone' : 'email';
  const phone = state.authMethod==='phone';
  const otpStep = phone && state.authStep==='otp';
  const mp = $('#auth-method-phone'), me = $('#auth-method-email');
  if(mp){ mp.classList.toggle('active', phone); mp.setAttribute('aria-pressed', String(phone)); }
  if(me){ me.classList.toggle('active', !phone); me.setAttribute('aria-pressed', String(!phone)); }
  const emailPane = $('#auth-email-pane'), phonePane = $('#auth-phone-pane'), otpPane = $('#auth-otp-pane');
  const signupFields = $('#signup-fields');
  if(emailPane) emailPane.hidden = phone;
  if(phonePane) phonePane.hidden = !phone || otpStep;
  if(otpPane) otpPane.hidden = !otpStep;
  if(signupFields) signupFields.hidden = otpStep || state.authMode!=='signup';
  const email = $('#auth-email'), pw = $('#auth-password'), phoneInput = $('#auth-phone');
  if(email) email.required = !phone;
  if(pw) pw.required = !phone;
  if(phoneInput) phoneInput.required = phone && !otpStep;
  const rememberRow = $('#remember-signin-row');
  if(rememberRow) rememberRow.hidden = !(!phone && state.authMode==='signin');
  const resetLink = $('#phone-reset-link');
  if(resetLink) resetLink.hidden = phone;
  const forgot = $('#auth-forgot');
  if(forgot) forgot.hidden = state.authMode!=='signin' || otpStep;
  if(pw && !phone) pw.autocomplete = state.authMode==='signup' ? 'new-password' : 'current-password';
  const help = $('#auth-help');
  if(help){
    if(otpStep) help.textContent = (state.phoneResetArmed || state.phoneOtp.purpose==='reset') ? 'Verify your code, then choose a new password.' : 'Verify your code to continue.';
    else if(phone) help.textContent = '';
    else help.textContent = 'Sign in to continue.';
  }
  if(otpStep && state.phoneOtp && state.phoneOtp.phone){ try{ const lbl = $('#otp-phone-label'); if(lbl) lbl.textContent = state.phoneOtp.phone; }catch(e){} }
  syncPhoneSubmitLabel();
  clearAuthFeedback();
  if(otpStep){ try{ const first = $('.otp-box'); if(first) first.focus({preventScroll:true}); }catch(e){} }
}
function syncPhoneSubmitLabel(){
  const submit = $('#auth-submit');
  if(!submit) return;
  if(state.authMethod!=='phone'){ submit.textContent = state.authMode==='signup' ? 'Create account' : 'Sign in'; return; }
  if(state.authStep==='otp'){
    if(state.phoneResetArmed || state.phoneOtp.purpose==='reset') submit.textContent = 'Verify code';
    else submit.textContent = state.authMode==='signup' ? 'Verify & create account' : 'Verify & sign in';
  } else {
    if(state.phoneResetArmed) submit.textContent = 'Send reset code';
    else submit.textContent = 'Send verification code';
  }
}
function stopOtpTimer(){ if(state.otpTimer){ clearInterval(state.otpTimer); state.otpTimer = null; } }
function startOtpTimer(){
  stopOtpTimer();
  const status = $('#otp-status'), resend = $('#otp-resend');
  const tick = () => {
    const leftMs = Math.max(0, (state.phoneOtp.resendAt||0) - Date.now());
    const leftS = Math.ceil(leftMs/1000);
    if(resend){
      if(leftS>0){ resend.disabled = true; resend.textContent = 'Resend code ('+leftS+'s)'; }
      else { resend.disabled = state.phoneOtp.resendCount>=5; resend.textContent = 'Resend code'; }
    }
    if(status) status.textContent = leftS>0 ? 'A code was sent. Enter the 6 digits here.' : 'Did not get a code? You can request another.';
    if(leftS<=0) stopOtpTimer();
  };
  tick();
  state.otpTimer = setInterval(tick, 1000);
}
function clearPhoneState(keepPhone){
  stopOtpTimer();
  try{ const lbl = $('#otp-phone-label'); if(lbl && !keepPhone) lbl.textContent = ''; }catch(e){}
  if(!keepPhone && state.phoneOtp) state.phoneOtp.phone = null;
  state.phoneOtp.attempts = 0;
  state.phoneOtp.resendCount = 0;
  state.phoneOtp.resendAt = 0;
  state.phoneOtp.expiresAt = 0;
  state.phoneOtp.purpose = null;
  clearOtpBoxes();
}
async function sendPhoneOtp(purposeOverride, channelOverride){
  if(state.phoneBusy) return;
  const channel = channelOverride || 'sms';
  const purpose = (purposeOverride && ['signup','signin','reset'].includes(purposeOverride)) ? purposeOverride : (purposeOverride && purposeOverride==='resend' ? (state.phoneOtp.purpose||phonePurpose()) : phonePurpose());
  if(publicFlags.pause_signups && (purpose==='signup' || state.authMode==='signup')){ authFeedback('Sign-ups are paused by the owner.'); return; }
  if(!live||!supabase){ authFeedback('Phone sign-in needs the connected public backend.'); return; }
  const rawPhone = $('#auth-phone') ? $('#auth-phone').value.trim() : '';
  const phone = normalizePhone(rawPhone);
  if(!phone){ authFeedback('Enter a valid phone number.'); try{ $('#auth-phone')?.focus(); }catch(e){} return; }
  const now = Date.now();
  if(state.phoneOtp.resendAt && now < state.phoneOtp.resendAt && state.phoneOtp.phone===phone && state.authStep==='otp'){
    authFeedback('Please wait a few seconds before requesting another code.'); return;
  }
  if(state.phoneOtp.resendCount>=5 && purposeOverride==='resend'){ authFeedback('Too many code requests. Wait a few minutes, then try again.'); return; }
  if(state.authMode==='signup' && purpose!=='reset'){
    const name = $('#signup-name') ? $('#signup-name').value.trim() : '';
    const handle = safeHandle($('#signup-handle') ? $('#signup-handle').value : '');
    if(!name || handle.length<3){ authFeedback('Enter a display name and a username with at least 3 letters or numbers.'); return; }
  }
  const form = $('#auth-form'), submit = $('#auth-submit'), toggle = $('#auth-toggle');
  state.phoneBusy = true;
  clearAuthFeedback();
  submit.disabled = true; if(toggle) toggle.disabled = true;
  form.setAttribute('aria-busy','true');
  try{ form.querySelectorAll('input').forEach(i=>{ if(i.classList && !i.classList.contains('otp-box')) i.disabled = false; }); }catch(e){}
  const prevLabel = submit.textContent; submit.textContent = 'Sending code…';
  try{
    const _displayName = ($('#signup-name')||{}).value ? String(($('#signup-name')||{}).value).trim() : '';
    const _username = safeHandle(($('#signup-handle')||{}).value || '');
    // v72-telegram branch (channel === 'telegram')
    if(channel === 'telegram'){
      const _tgUrl = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.SUPABASE_URL) || cfg.SUPABASE_URL;
      const _tgKey = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.SUPABASE_ANON_KEY) || cfg.SUPABASE_ANON_KEY;
      const _tgUser = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.TELEGRAM_BOT_USERNAME) || TELEGRAM_BOT_USERNAME;
      const _tgRes = await withTimeout(fetch(_tgUrl + '/functions/v1/telegram-otp-send', { method: 'POST', headers: { 'apikey': _tgKey, 'Authorization': 'Bearer ' + _tgKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: phone, purpose: purpose, display_name: _displayName, username: _username, link_token: (state.telegramLinkToken||null) }) }), 20000, 'Verification code');
      let _tgJson = null; try{ _tgJson = await _tgRes.json(); }catch(e){}
      if(_tgJson && _tgJson.need_link && _tgJson.error && /not linked/i.test(String(_tgJson.error))){
        // Need user to /start bot with a link_token. If backend didn't give token, we fabricate one tied to telegram_links? Backend should return link_token - handle both.
        let tok = _tgJson.link_token || state.telegramLinkToken || '';
        if(!tok){
          // fallback: ask backend to create link via second chance - show generic start link
          tok = _tgJson.link_token || '';
        }
        state.telegramLinkToken = tok || state.telegramLinkToken || null;
        const linkEl = document.getElementById('telegram-link');
        const hintEl = document.getElementById('telegram-link-hint');
        const botUser = _tgJson.bot_username || _tgUser || 'ethiogram_verification_bot';
        if(linkEl){
          linkEl.hidden = false;
          linkEl.href = 'https://t.me/' + botUser + (tok ? ('?start=' + encodeURIComponent(tok)) : '');
          linkEl.textContent = 'Tap to connect Telegram: @' + botUser;
        }
        if(hintEl) hintEl.hidden = false;
        authFeedback('Tap the Telegram link below, press Start in Telegram, then come back and tap Send code via Telegram again.', 'success');
        try{ const lb = document.getElementById('auth-telegram-btn'); if(lb) lb.disabled=false; }catch(e){}
        state.phoneBusy=false; submit.disabled=false; if(toggle) toggle.disabled=false; form.removeAttribute('aria-busy'); syncPhoneSubmitLabel();
        return;
      }
      if(!_tgJson || _tgJson.status !== 'queued'){ throw new Error((_tgJson && _tgJson.error) || 'telegram_send_failed'); }
      state.telegramLinkToken = null;
      try{ const l=document.getElementById('telegram-link'); if(l) l.hidden=true; const h=document.getElementById('telegram-link-hint'); if(h) h.hidden=true; }catch(e){}
      state.phoneOtp = { phone: phone, purpose: purpose, expiresAt: now + 600000, resendAt: now + 30000, attempts: 0, resendCount: (state.phoneOtp.resendCount||0)+1, codeSentAt: now, channel: 'telegram' };
      try{ const lbl = $('#otp-phone-label'); if(lbl) lbl.textContent = phone; }catch(e){}
      if(purpose==='reset') state.phoneResetArmed = true;
      state.authStep = 'otp';
      setAuthMethod('phone');
      try{ localStorage.setItem('ethiogram_telegram_linked','1'); }catch(e){}
      authFeedback('Code sent to your Telegram — enter 6 digits here.', 'success');
      startOtpTimer();
      state.phoneBusy=false; submit.disabled=false; if(toggle) toggle.disabled=false; form.removeAttribute('aria-busy'); syncPhoneSubmitLabel();
      return;
    }
    // v70-gateway otp-send: custom OTP via Edge Function (replaces Twilio phone provider)
    const _supabaseUrl = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.SUPABASE_URL) || cfg.SUPABASE_URL;
    const _anonKey = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.SUPABASE_ANON_KEY) || cfg.SUPABASE_ANON_KEY;
    // _displayName/_username defined above (v72 telegram fix)
    const _sendRes = await withTimeout(fetch(_supabaseUrl + '/functions/v1/otp-send', { method: 'POST', headers: { 'apikey': _anonKey, 'Authorization': 'Bearer ' + _anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: phone, purpose: purpose, display_name: _displayName, username: _username }) }), 20000, 'Verification code');
    let _sendJson = null; try{ _sendJson = await _sendRes.json(); }catch(e){}
    if(!_sendJson || _sendJson.status !== 'queued'){ throw new Error((_sendJson && _sendJson.error) || 'otp_send_failed'); }
    state.phoneOtp = state.phoneOtp || {}; state.phoneOtp.gatewayOnline = !!_sendJson.gateway_online; state.phoneOtp.v70QueueId = _sendJson.id || null;
    state.phoneOtp = { phone: phone, purpose: purpose, expiresAt: now + 600000, resendAt: now + 30000, attempts: 0, resendCount: (state.phoneOtp.resendCount||0)+1, codeSentAt: now };
    try{ const lbl = $('#otp-phone-label'); if(lbl) lbl.textContent = phone; }catch(e){}
    if(purpose==='reset') state.phoneResetArmed = true;
    state.authStep = 'otp';
    setAuthMethod('phone');
    authFeedback((state.phoneOtp.gatewayOnline===false) ? 'Code queued with the Ethiogram gateway (spare phone looks offline) — keep the spare phone ON, charged and online; the code will arrive within 60 seconds once it is online. Enter the 6 digits here.' : 'If this number can receive codes, a 6-digit code is on its way by SMS from your Ethio Telecom gateway.', 'success');
    startOtpTimer();
  }catch(err){
    console.error('Ethiogram phone OTP request failed:', err);
    authFeedback('Could not send a code right now. Check the number and try again in a minute.');
  }finally{
    state.phoneBusy = false;
    submit.disabled = false; if(toggle) toggle.disabled = false;
    form.removeAttribute('aria-busy');
    syncPhoneSubmitLabel();
  }
}
async function resendPhoneOtp(){
  if(!state.phoneOtp.phone || state.phoneBusy) return;
  if(state.phoneOtp.resendCount>=5){ authFeedback('Too many code requests. Wait a few minutes, then try again.'); return; }
  const now = Date.now();
  if(now < (state.phoneOtp.resendAt||0)){ authFeedback('Please wait a few seconds before requesting another code.'); return; }
  await sendPhoneOtp(state.phoneOtp.purpose==='reset' ? 'reset' : (state.phoneOtp.purpose||undefined));
  if(state.authStep==='otp'){ state.phoneOtp.resendCount = (state.phoneOtp.resendCount||1); }
}
async function verifyPhoneOtp(){
  if(state.phoneBusy) return;
  const phone = state.phoneOtp.phone;
  if(!phone){ authFeedback('Request a code first.'); state.authStep = 'form'; setAuthMethod('phone'); return; }
  if((state.phoneOtp.attempts||0) >= 5){ authFeedback('Too many tries. Tap Resend code for a fresh code.'); return; }
  const code = otpCode();
  if(!/^\d{6}$/.test(code)){ authFeedback('Enter the 6-digit code sent to your phone.'); try{ $$('.otp-box').find(b=>!b.value)?.focus(); }catch(e){} return; }
  const form = $('#auth-form'), submit = $('#auth-submit'), toggle = $('#auth-toggle');
  state.phoneBusy = true;
  clearAuthFeedback();
  submit.disabled = true; if(toggle) toggle.disabled = true;
  form.setAttribute('aria-busy','true');
  submit.textContent = state.phoneResetArmed || state.phoneOtp.purpose==='reset' ? 'Verifying…' : (state.authMode==='signup' ? 'Creating account…' : 'Signing in…');
  try{
    // v70-gateway otp-verify: verify 6-digit code in Edge (sms_queue), then
    // exchange the returned magiclink token_hash for a session (no Twilio verifyOtp)
    const _supabaseUrl2 = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.SUPABASE_URL) || cfg.SUPABASE_URL;
    const _anonKey2 = (window.ETHIOGRAM_CONFIG && window.ETHIOGRAM_CONFIG.SUPABASE_ANON_KEY) || cfg.SUPABASE_ANON_KEY;
    const _verifyPurpose = state.phoneOtp.purpose || phonePurpose();
    const _verRes = await withTimeout(fetch(_supabaseUrl2 + '/functions/v1/otp-verify', { method: 'POST', headers: { 'apikey': _anonKey2, 'Authorization': 'Bearer ' + _anonKey2, 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: phone, code: code, purpose: _verifyPurpose }) }), 20000, 'Verification');
    let _verJson = null; try{ _verJson = await _verRes.json(); }catch(e){}
    if(!_verJson || !_verJson.token_hash){ throw new Error((_verJson && _verJson.error) || 'otp_verify_failed'); }
    const { data, error } = await withTimeout(supabase.auth.verifyOtp({ token_hash: _verJson.token_hash, type: 'magiclink' }), 20000, 'Verification');
    if(error) throw error;
    const session = data && data.session;
    if(!session || !session.user){ throw new Error('otp_no_session'); }
    const purpose = state.phoneOtp.purpose || phonePurpose();
    const userId = session.user.id;
    const resetArmed = state.phoneResetArmed || purpose==='reset';
    clearOtpBoxes();
    try{ await logSmsUsage(purpose, phone, userId); }catch(e){}
    state.phoneBusy = false;
    try{ $('#auth-dialog').close(); }catch(e){}
    if(resetArmed){
      await setSession(session);
      state.recoverySessionReady = true;
      setRecoveryMarker(true);
      const resetDialog = $('#password-reset-dialog');
      if(resetDialog){ try{ resetDialog.showModal(); }catch(e){} try{ $('#reset-password')?.focus(); }catch(e){} }
      state.phoneResetArmed = false;
      state.authStep = 'form';
      clearPhoneState(false);
      notice('Phone verified. Choose a new password.', 'success');
    } else {
      await setSession(session);
      state.authStep = 'form';
      clearPhoneState(false);
      notice(state.authMode==='signup' ? 'Account created. Welcome to Ethiogram.' : 'Signed in with your phone number.', 'success');
    }
    try{ clearPhoneState(false); setAuthMethod('email'); }catch(e){}
  }catch(err){
    state.phoneOtp.attempts = (state.phoneOtp.attempts||0)+1;
    console.error('Ethiogram phone OTP verify failed (code not logged).', err);
    if((state.phoneOtp.attempts||0) >= 5) authFeedback('Too many tries. Tap Resend code for a fresh code.');
    else authFeedback('Invalid or expired code. Check the 6 digits and try again.');
    try{
      clearOtpBoxes();
      const first = $('.otp-box'); if(first) first.focus({preventScroll:true});
    }catch(e){}
  }finally{
    state.phoneBusy = false;
    submit.disabled = false; if(toggle) toggle.disabled = false;
    form.removeAttribute('aria-busy');
    syncPhoneSubmitLabel();
  }
}
async function phoneAuthSubmit(){
  if(state.authStep==='otp'){ await verifyPhoneOtp(); return; }
  await sendPhoneOtp();
}
function handleOtpInput(e){
  const box = e.target;
  const digits = String(box.value||'').replace(/\D/g,'');
  if(!digits){ box.value = ''; return; }
  if(digits.length>1){
    const boxes = $$('.otp-box');
    const start = boxes.indexOf(box);
    for(let i=0;i<digits.length && (start+i)<boxes.length;i++){ boxes[start+i].value = digits[i]; }
    const nextIdx = Math.min(boxes.length-1, start+digits.length);
    try{ boxes[nextIdx].focus(); }catch(_){}
    if(otpCode().length===6){ const s=$('#auth-submit'); if(s&&!s.disabled&&!state.phoneBusy){ verifyPhoneOtp(); } }
    return;
  }
  box.value = digits[0];
  const boxes = $$('.otp-box');
  const idx = boxes.indexOf(box);
  if(idx>=0 && idx<boxes.length-1){ try{ boxes[idx+1].focus(); }catch(_){} }
  if(otpCode().length===6){ const s=$('#auth-submit'); if(s&&!s.disabled&&!state.phoneBusy){ verifyPhoneOtp(); } }
}
function handleOtpKeydown(e){
  if(e.key==='Backspace' && !e.target.value){
    const boxes = $$('.otp-box');
    const idx = boxes.indexOf(e.target);
    if(idx>0){ try{ boxes[idx-1].focus(); }catch(_){} }
  } else if(e.key==='ArrowLeft'){ const boxes=$$('.otp-box'); const idx=boxes.indexOf(e.target); if(idx>0){ try{ boxes[idx-1].focus(); }catch(_){} } }
  else if(e.key==='ArrowRight'){ const boxes=$$('.otp-box'); const idx=boxes.indexOf(e.target); if(idx>=0&&idx<boxes.length-1){ try{ boxes[idx+1].focus(); }catch(_){} } }
  else if(e.key==='Enter'){ e.preventDefault(); if(otpCode().length===6){ verifyPhoneOtp(); } }
}
function handleOtpPaste(e){
  e.preventDefault();
  const text = ((e.clipboardData||window.clipboardData||{}).getData ? (e.clipboardData||window.clipboardData).getData('text') : '').replace(/\D/g,'').slice(0,6);
  if(!text) return;
  const boxes = $$('.otp-box');
  const start = Math.max(0, boxes.indexOf(e.target));
  for(let i=0;i<text.length && (start+i)<boxes.length;i++){ boxes[start+i].value = text[i]; }
  const nextIdx = Math.min(boxes.length-1, start+text.length);
  try{ boxes[nextIdx].focus(); }catch(_){}
  if(otpCode().length===6){ const s=$('#auth-submit'); if(s&&!s.disabled&&!state.phoneBusy){ verifyPhoneOtp(); } }
}


let authSubmitBusy=false;
async function authSubmit(e){
 if(publicFlags.pause_signups && state.authMode==='signup'){notice('Sign-ups are paused by the owner.','error');return;}
 e.preventDefault();
 if(state.authMethod==='phone'){ await phoneAuthSubmit(); return; }
 const email=$('#auth-email').value.trim(),password=$('#auth-password').value;
 if(state.authMode==='signup'){
  const name=$('#signup-name').value.trim(),handle=safeHandle($('#signup-handle').value);
  if(!name||handle.length<3){authFeedback('Enter a display name and a username with at least 3 letters or numbers.');return;}
 }
 const form=$('#auth-form'),submit=$('#auth-submit'),toggle=$('#auth-toggle');
 if(submit.disabled||authSubmitBusy)return;
 authSubmitBusy=true;
 clearAuthFeedback();
 submit.disabled=true;toggle.disabled=true;form.setAttribute('aria-busy','true');
 try{ form.querySelectorAll('input').forEach(i=>i.disabled=true); }catch(e){}
 submit.textContent=state.authMode==='signup'?'Creating account…':'Signing in…';
 try{
  if(live){
   let data,error;
   if(state.authMode==='signup'){
    const name=$('#signup-name').value.trim(),handle=safeHandle($('#signup-handle').value);
    ({data,error}=await withTimeout(supabase.auth.signUp({email,password,options:{data:{display_name:name,username:handle}}}),15000,'Sign-up'));
   }else{
    ({data,error}=await withTimeout(supabase.auth.signInWithPassword({email,password}),15000,'Sign-in'));
   }
   if(error){authFeedback(error.message||'Could not complete your request. Please try again.');return;}
   if(state.authMode==='signin'){
    const wantRemember=Boolean(document.getElementById('remember-signin')?.checked);
    try{ if(wantRemember){ localStorage.setItem(rememberSignInKey,'true'); saveRememberedCredentials(email,password); } else { localStorage.removeItem(rememberSignInKey); clearSavedCredentials(); } }catch(e){}
   } else setSavedEmail(email);
   $('#auth-dialog').close();
   if(state.authMode==='signup'){
    if(data.session)await setSession(data.session);else notice('Check your email to confirm your account, then sign in.','success');
   }else await setSession(data.session);
  }else{
   if(state.authMode==='signup'){
    const name=$('#signup-name').value.trim(),handle=safeHandle($('#signup-handle').value);
    state.user={id:uid(),email,app_metadata:{}};state.profile={id:state.user.id,display_name:name,username:handle,bio:'',created_at:new Date().toISOString()};state.demo.profile=state.profile;state.profiles.set(state.profile.id,state.profile);saveDemo();
   }else if(state.demo.profile){state.user={id:state.demo.profile.id,email,app_metadata:{}};state.profile=state.demo.profile;}
   else{notice('Create a local demo profile first. No real account is created in demo mode.','error');$('#auth-toggle').click();return;}
   $('#auth-dialog').close();renderAuth();await refresh();notice('Local demo only: this profile is stored in this browser, not shared online.','success');
  }
 }catch(err){
  console.error('Ethiogram authentication request failed:',err);
  const raw=err?.message&&typeof err.message==='string'?err.message:'';
  const message=/timed out/i.test(raw)?'Sign-in is taking too long. Check your connection, then tap Try again.':(raw?'Sign-in could not reach the service: '+raw:'Could not complete sign-in. Check your connection and try again.');
  authFeedback(message);
 }finally{
  authSubmitBusy=false;
  submit.disabled=false;toggle.disabled=false;form.removeAttribute('aria-busy');
  try{ form.querySelectorAll('input').forEach(i=>i.disabled=false); }catch(e){}
  submit.textContent=state.authMode==='signup'?'Create account':'Sign in';
 }
}
async function createPost(e){
 e.preventDefault();if(!guard())return;const _raw=$('#post-text').value.trim(),file=$('#post-media').files[0];const body=state.feeling?((state.feeling==='clear'?'':(state.feeling+'\n'))+_raw):_raw;
 const _pollB=document.getElementById('poll-builder');const _usePoll=_pollB&&!_pollB.hidden;let _poll=null;if(_usePoll){const _opts=[...document.querySelectorAll('#poll-opts .poll-opt')].map(x=>x.value.trim()).filter(Boolean);if(_opts.length<2){notice('Poll needs at least 2 options.','error');return;}_poll={q:(document.getElementById('poll-q').value.trim()||body),options:_opts};}const _loc=(document.getElementById('composer-location')?.value||'').trim();const _tags=(document.getElementById('composer-tag')?.value||'').trim();const _priv=document.getElementById('composer-privacy')?.value||'public';const _extras={poll:_poll,location:_loc,tags:_tags,privacy:_priv};
 if(!navigator.onLine&&!file){const _q=loadOutbox();_q.push({body,id:'o_'+Date.now(),createdAt:new Date().toISOString()});saveOutbox(_q);$('#post-text').value='';state.feeling='';notice('Offline — post queued and will send when you reconnect.','success');return;}
 if(!navigator.onLine&&file){notice('You are offline. Photos need a connection — text posts queue automatically.','error');return;}if(!body&&!file){notice('Write something or choose a photo/video.','error');return;}
 if(!live){notice('Photo/video uploads need the connected public backend; local demo mode cannot publish files.','error');return;}
 let mediaPath=null;try{if(file)mediaPath=await uploadPublicMedia(file,'post');const mediaType=file?(file.type.startsWith('video/')?'video':'image'):null;let _newPostId=null;try{const _try=await supabase.from('posts').insert({author_id:state.user.id,body,media_path:mediaPath,media_type:mediaType}).select('id').single();if(_try.error)throw _try.error;_newPostId=_try.data&&_try.data.id;}catch(_e){const {error}=await supabase.from('posts').insert({author_id:state.user.id,body,media_path:mediaPath,media_type:mediaType});if(error){if(mediaPath)await removeOwnedMedia(mediaPath);notice(error.message,'error');return;}} try{if(_newPostId&&(_poll||_loc||_tags||_priv!=='public')){const _m=postExtras();_m[_newPostId]=_extras;saveMap('extras',_m);}else if(!_newPostId){const _m=postExtras();_m['local_'+Date.now()]=_extras;saveMap('extras',_m);}}catch(e){}if(error){if(mediaPath)await removeOwnedMedia(mediaPath);notice(error.message,'error');return;}}catch(err){if(mediaPath)await removeOwnedMedia(mediaPath);notice(err.message||'Media upload failed.','error');return;}
 $('#post-text').value='';clearPostMedia();await refresh();try{composerSync();}catch(e){}notice('Your post is live.','success');
}
async function saveProfile(e){
 e.preventDefault();if(!guard())return;const profile={display_name:$('#profile-name').value.trim(),username:safeHandle($('#profile-handle').value),bio:$('#profile-bio').value.trim()};const avatarFile=$('#profile-avatar-file').files[0];if(!profile.display_name||profile.username.length<3){notice('Add a name and a username with at least 3 characters.','error');return;}
 if(avatarFile&&!live){notice('Profile photo uploads need the connected public backend.','error');return;}
 if(live){let newAvatar=null;try{if(avatarFile)newAvatar=await uploadPublicMedia(avatarFile,'avatar');const payload=newAvatar?{...profile,avatar_path:newAvatar}:profile;const {error}=await supabase.from('profiles').update(payload).eq('id',state.user.id);if(error){if(newAvatar)await removeOwnedMedia(newAvatar);notice(error.message,'error');return;}const oldAvatar=state.profile?.avatar_path;if(newAvatar&&oldAvatar&&oldAvatar!==newAvatar)await removeOwnedMedia(oldAvatar);}catch(err){if(newAvatar)await removeOwnedMedia(newAvatar);notice(err.message||'Profile photo upload failed.','error');return;}}
 else{state.profile={...state.profile,...profile};state.demo.profile=state.profile;state.profiles.set(state.profile.id,state.profile);saveDemo();}
 try{const _about={work:($('#profile-work')?.value||'').trim(),education:($('#profile-education')?.value||'').trim(),location:($('#profile-location')?.value||'').trim(),birthday:($('#profile-birthday')?.value||''),customUrl:($('#profile-custom-url')?.value||'').trim().toLowerCase().replace(/[^a-z0-9_-]/g,''),mood:($('#profile-mood')?.value||'').trim(),music:($('#profile-music')?.value||'').trim(),promptQ1:($('#profile-prompt-q1')?.value||'').trim(),promptA1:($('#profile-prompt-a1')?.value||'').trim(),promptQ2:($('#profile-prompt-q2')?.value||'').trim(),promptA2:($('#profile-prompt-a2')?.value||'').trim(),privacyFriends:$('#profile-privacy-friends')?.value||'public',privacyPhotos:$('#profile-privacy-photos')?.value||'public',featuredGroups:($('#profile-featured-groups')?.value||'').trim(),featuredPages:($('#profile-featured-pages')?.value||'').trim(),featuredVideos:($('#profile-featured-videos')?.value||'').trim(),introDataUrl:loadAbout(state.user.id).introDataUrl||'',introKind:loadAbout(state.user.id).introKind||'',coverPath:loadAbout(state.user.id).coverPath||''};try{const _fr=document.getElementById('avatar-frame-select')?.value||'';localStorage.setItem(uxKey('frame'),_fr);applyFrame();_about.frame=_fr;}catch(e){}const _cf=$('#profile-cover-file')?.files[0];if(_cf)_about.coverPath=await compressCoverDataUrl(_cf);if(state._removeCover)_about.coverPath='';state._removeCover=false;const _if=$('#profile-intro-file')?.files[0];if(_if){_about.introDataUrl=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(_if);});_about.introKind=_if.type&&_if.type.startsWith('video')?'video':'audio';if($('#profile-intro-file'))$('#profile-intro-file').value='';}saveAbout(state.user.id,_about);if($('#profile-cover-file'))$('#profile-cover-file').value='';}catch(e){console.warn('About save',e);}
 $('#profile-avatar-file').value='';$('#avatar-file-label').textContent='Choose profile photo';$('#remove-avatar-photo').hidden=true;if(state.avatarPreviewUrl){URL.revokeObjectURL(state.avatarPreviewUrl);state.avatarPreviewUrl=null;}await loadProfile();await refresh();notice('Profile saved.','success');
}
async function toggleFollow(id){if(!guard())return;if(id===state.user.id)return;const _wasFollowing=state.following.has(id);if(_wasFollowing)state.following.delete(id);else state.following.add(id);try{if(state.screen==='profile')renderProfilePosts();else if(state.screen==='member-profile')renderMemberProfile(false);if(state.screen==='discover')renderDiscover();}catch(e){}if(live){const res=_wasFollowing?await supabase.from('follows').delete().eq('follower_id',state.user.id).eq('followed_id',id):await supabase.from('follows').insert({follower_id:state.user.id,followed_id:id});if(res.error){if(_wasFollowing)state.following.add(id);else state.following.delete(id);notice(res.error.message,'error');return;}}else{const i=state.demo.follows.findIndex(x=>x.follower_id===state.user.id&&x.followed_id===id);if(i>=0)state.demo.follows.splice(i,1);else state.demo.follows.push({follower_id:state.user.id,followed_id:id});saveDemo();}await refresh();}
async function toggleLike(id){if(!guard())return;if(live){const exists=await supabase.from('likes').select('post_id').eq('post_id',id).eq('user_id',state.user.id).maybeSingle();if(exists.error){notice(exists.error.message,'error');return;}const res=exists.data?await supabase.from('likes').delete().eq('post_id',id).eq('user_id',state.user.id):await supabase.from('likes').insert({post_id:id,user_id:state.user.id});if(res.error){notice(res.error.message,'error');return;}}else{const i=state.demo.likes.findIndex(x=>x.post_id===id&&x.user_id===state.user.id);if(i>=0)state.demo.likes.splice(i,1);else state.demo.likes.push({post_id:id,user_id:state.user.id});saveDemo();}await refresh();}
async function addComment(form){
 if(!guard())return;
 const input=form.elements.namedItem('comment'),submit=form.querySelector('button[type=submit]');
 const postId=form.dataset.post,body=String(new FormData(form).get('comment')||'').trim(),parentId=form.dataset.parent||null;
 if(!body)return;
 if(submit?.disabled)return;
 const originalLabel=submit?.textContent||'Send';
 if(submit){submit.disabled=true;submit.textContent='Sending…';}
 form.setAttribute('aria-busy','true');
 let posted=false;
 try{
  if(live){
   const {error}=await supabase.from('comments').insert({post_id:postId,author_id:state.user.id,body,parent_comment_id:parentId});
   if(error)throw error;
  }else{
   state.demo.comments.push({id:uid(),post_id:postId,author_id:state.user.id,body,parent_comment_id:parentId,created_at:new Date().toISOString(),edited_at:null});
   saveDemo();
  }
  posted=true;
  if(input)input.value='';
  try{await refresh();if(state.commentsPanelOpen){commentsPanelScrollBottom=true;await renderCommentsPanel();}notice('Comment posted.','success');}
  catch(refreshError){console.error('Ethiogram comment refresh failed after accepted insert:',refreshError);notice('Your comment was submitted, but the feed could not refresh. Reload to see it.','error');}
 }catch(err){
  console.error('Ethiogram comment insert failed:',err);
  const reason=typeof err?.message==='string'&&err.message.trim()?` ${err.message.trim()}`:'';
  notice(`Comment wasn’t posted.${reason}`,'error');
 }finally{
  form.removeAttribute('aria-busy');
  if(submit){submit.disabled=false;submit.textContent=originalLabel;}
  if(!posted&&input)input.focus({preventScroll:true});
 }
}
async function editComment(form){
 if(!guard())return;const id=form.dataset.id,body=String(new FormData(form).get('comment')||'').trim();if(!body)return;
 if(live){const {error}=await supabase.from('comments').update({body,edited_at:new Date().toISOString()}).eq('id',id).eq('author_id',state.user.id);if(error){notice(error.message,'error');return;}}
 else {const row=state.demo.comments.find(c=>c.id===id&&c.author_id===state.user.id);if(!row)return;row.body=body;row.edited_at=new Date().toISOString();saveDemo();}
 await refresh();if(state.commentsPanelOpen)renderCommentsPanel();
}
async function toggleCommentReaction(id,reaction){
 if(!guard())return;
 if(live){const {error}=await supabase.rpc('toggle_comment_reaction',{p_comment_id:id,p_reaction:reaction});if(error){notice(error.message,'error');return;}}
 else {state.demo.commentReactions=state.demo.commentReactions||[];const i=state.demo.commentReactions.findIndex(r=>r.comment_id===id&&r.user_id===state.user.id&&r.reaction===reaction);if(i>=0)state.demo.commentReactions.splice(i,1);else state.demo.commentReactions.push({comment_id:id,user_id:state.user.id,reaction});saveDemo();}
 await refresh();if(state.commentsPanelOpen)renderCommentsPanel();
}
async function showPostLikers(postId){
 if(!guard())return;const dialog=$('#likers-dialog'),list=$('#likers-list');if(!dialog||!list)return;list.innerHTML='<div class="empty-state">Loading…</div>';dialog.showModal();
 let rows=[];if(live){const {data,error}=await supabase.rpc('get_post_likers',{p_post_id:postId});if(error){list.innerHTML='<div class="empty-state">Couldn’t load likes right now.</div>';return;}rows=data||[];}else rows=state.demo.likes.filter(l=>l.post_id===postId).map(l=>{const p=profileOf(l.user_id);return {user_id:l.user_id,display_name:p.display_name,username:p.username};});if(!rows.length){list.innerHTML='<div class="empty-state">No visible likes yet.</div>';return;}
 list.innerHTML=rows.map(user=>`<button type="button" class="liker-row" data-action="open-profile" data-id="${escapeHtml(user.user_id)}"><span class="avatar">${escapeHtml(initials({display_name:user.display_name,username:user.username}))}</span><span><strong>${escapeHtml(user.display_name||user.username||'Member')}</strong><span class="author-handle">@${escapeHtml(user.username||'member')}</span></span></button>`).join('');
}
async function deletePost(id){if(live){const mediaPath=state.posts.find(p=>p.id===id)?.media_path;const {error}=await supabase.from('posts').delete().eq('id',id).eq('author_id',state.user.id);if(error){notice(error.message,'error');return;}if(mediaPath)await removeOwnedMedia(mediaPath);}else{state.demo.posts=state.demo.posts.filter(p=>p.id!==id);state.demo.comments=state.demo.comments.filter(c=>c.post_id!==id);state.demo.likes=state.demo.likes.filter(l=>l.post_id!==id);saveDemo();}await refresh();}
async function deleteComment(id){if(live){const {error}=await supabase.from('comments').delete().eq('id',id).eq('author_id',state.user.id);if(error){notice(error.message,'error');return;}}else{const removed=state.demo.comments.find(c=>c.id===id);state.demo.comments=state.demo.comments.filter(c=>c.id!==id);if(removed)state.demo.comments.forEach(c=>{if(c.parent_comment_id===id)c.parent_comment_id=removed.parent_comment_id||null;});state.demo.commentReactions=(state.demo.commentReactions||[]).filter(r=>r.comment_id!==id);saveDemo();}await refresh();if(state.commentsPanelOpen)renderCommentsPanel();}
async function toggleBlock(id){if(!guard())return;if(id===state.user.id)return;if(live){const exists=state.blocked.has(id);const res=exists?await supabase.from('blocks').delete().eq('blocker_id',state.user.id).eq('blocked_id',id):await supabase.from('blocks').insert({blocker_id:state.user.id,blocked_id:id});if(res.error){notice(res.error.message,'error');return;}}else{const i=state.demo.blocks.findIndex(x=>x.blocker_id===state.user.id&&x.blocked_id===id);if(i>=0)state.demo.blocks.splice(i,1);else state.demo.blocks.push({blocker_id:state.user.id,blocked_id:id});saveDemo();}await refresh();notice(state.blocked.has(id)?'Account blocked.':'Account unblocked.','success');}
function reportPost(id,type='post'){if(!guard())return;state.reportPost=id;state.reportType=type;$('#report-form').reset();const titles={post:'Report this post',profile:'Report this account',comment:'Report this comment'};$('#report-dialog-title').textContent=titles[type]||'Report this content';$('#report-help').textContent=type==='profile'?'Tell moderators what concerns you. Reports are private to you and moderators; submitting one does not automatically remove an account.':'Tell moderators what needs review. Reports are private to you and moderators; submitting one does not automatically remove content.';$('#report-dialog').showModal();}
async function submitReport(e){e.preventDefault();if(!guard())return;const payload={reporter_id:state.user.id,target_type:state.reportType,target_id:state.reportPost,reason:$('#report-reason').value,details:$('#report-details').value.trim()};if(live){const {error}=await supabase.from('reports').insert(payload);if(error){notice(error.message,'error');return;}}else{state.demo.reports.unshift({...payload,id:uid(),status:'new',created_at:new Date().toISOString()});saveDemo();}$('#report-dialog').close();await renderSafety();notice('Report sent for moderator review.','success');}
async function moderate(action,id){if(!currentModerator()){notice('Moderator access is required.','error');return;}if(live){let res;if(action==='hide-post')res=await supabase.from('posts').update({moderation_hidden:true}).eq('id',id);else res=await supabase.from('reports').update({status:'resolved',resolved_at:new Date().toISOString(),resolved_by:state.user.id}).eq('id',id);if(res.error){notice(res.error.message,'error');return;}}else{if(action==='hide-post'){const p=state.demo.posts.find(x=>x.id===id);if(p)p.moderation_hidden=true;}else{const r=state.demo.reports.find(x=>x.id===id);if(r)r.status='resolved';}saveDemo();}await refresh();await renderModeration();notice('Moderation update saved.','success');}
function badgeText(count){return count>99?'99+':String(count);}
function updateBadges(){
 for(const el of $$('.notification-badge')){const n=state.notificationCount;el.hidden=!(Number.isFinite(n)&&n>0);if(!el.hidden)el.textContent=badgeText(n);}
 for(const el of $$('.message-badge')){const n=state.unreadDmCount;el.hidden=!(Number.isFinite(n)&&n>0);if(!el.hidden)el.textContent=badgeText(n);}
 for(const button of $$('[data-view="notifications"]'))button.setAttribute('aria-label',Number.isFinite(state.notificationCount)&&state.notificationCount>0?`Notifications, ${state.notificationCount} unread`:'Notifications');
 for(const button of $$('[data-view="messages"]'))button.setAttribute('aria-label',Number.isFinite(state.unreadDmCount)&&state.unreadDmCount>0?`Messages, ${state.unreadDmCount} unread`:'Messages');
 for(const el of $$('.missed-call-badge')){const n=state.missedCallCount;el.hidden=!(Number.isFinite(n)&&n>0);if(!el.hidden)el.textContent=badgeText(n);}
 for(const button of $$('[data-view="calls"]'))button.setAttribute('aria-label',Number.isFinite(state.missedCallCount)&&state.missedCallCount>0?`Calls, ${state.missedCallCount} missed call${state.missedCallCount===1?'':'s'}`:'Calls');
}
async function refreshBadgeCounts(){
 if(!live||!state.user){state.notificationCount=0;state.unreadDmCount=0;updateBadges();return;}
 if(state.badgeRefreshBusy)return;state.badgeRefreshBusy=true;
 try{
  const [notifications,dm]=await Promise.all([
   supabase.from('notifications').select('id',{count:'exact',head:true}).eq('recipient_id',state.user.id).is('read_at',null),
   supabase.rpc('unread_direct_message_count')
  ]);
  state.notificationCount=notifications.error?null:Number(notifications.count||0);
  state.unreadDmCount=dm.error?null:Number(dm.data||0);
  await refreshMissedCallCount();
 }catch(error){state.notificationCount=null;state.unreadDmCount=null;console.warn('Ethiogram activity counts unavailable:',error?.message||error);}
 finally{state.badgeRefreshBusy=false;updateBadges();}
}
function missedCallSeenKey(){return 'ethiogram_calls_seen_'+(state.user&&state.user.id?state.user.id:'anon');}
function loadMissedCallSeen(){if(state.missedCallSeenLoaded)return state.missedCallSeenAt;state.missedCallSeenLoaded=true;try{const v=localStorage.getItem(missedCallSeenKey());state.missedCallSeenAt=v&&!isNaN(Date.parse(v))?v:null;}catch(e){state.missedCallSeenAt=null;}return state.missedCallSeenAt;}
function saveMissedCallSeen(iso){state.missedCallSeenAt=iso;state.missedCallSeenLoaded=true;try{localStorage.setItem(missedCallSeenKey(),iso);}catch(e){}}
function clearMissedCallCount(){saveMissedCallSeen(new Date().toISOString());state.missedCallCount=0;updateBadges();}
async function refreshMissedCallCount(){
 if(!live||!state.user){state.missedCallCount=0;updateBadges();return;}
 const seen=loadMissedCallSeen();
 try{
  let q=supabase.from('direct_calls').select('id',{count:'exact',head:true}).eq('recipient_id',state.user.id).eq('status','missed');
  if(seen)q=q.gt('created_at',seen);
  const res=await q;
  if(res&&!res.error&&Number.isFinite(Number(res.count))){state.missedCallCount=Number(res.count||0);}
  else if(state.callRows&&state.callRows.length){state.missedCallCount=state.callRows.filter(r=>r.recipient_id===state.user.id&&r.status==='missed'&&(!seen||new Date(r.created_at).getTime()>Date.parse(seen))).length;}
  else if(state.missedCallCount==null)state.missedCallCount=0;
 }catch(e){
  if(state.callRows&&state.callRows.length){state.missedCallCount=state.callRows.filter(r=>r.recipient_id===state.user.id&&r.status==='missed'&&(!seen||new Date(r.created_at).getTime()>Date.parse(seen))).length;}
  else if(state.missedCallCount==null)state.missedCallCount=0;
 }
 updateBadges();
}
function startBadgeRefresh(){
 if(state.badgeTimer)return;
 state.badgeTimer=setInterval(()=>{if(document.visibilityState==='visible')refreshBadgeCounts();},30000);
 state.dmInboxRefreshTimer=setInterval(()=>{if(state.screen==='messages'&&!state.dmPeerId&&navigator.onLine&&document.visibilityState==='visible')renderMessages({refresh:true});},12000);
 window.addEventListener('focus',()=>{refreshBadgeCounts();if(state.screen==='messages'){if(state.dmPeerId)refreshConversationNow();else renderMessages();}});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){refreshBadgeCounts();if(state.screen==='messages'&&state.dmPeerId)refreshConversationNow();else if(state.screen==='messages')renderMessages({refresh:true});}else if(state.dmPeerId)stopConversationLive(true);});
 window.addEventListener('online',()=>{if(state.screen==='messages'){if(state.dmPeerId){stopConversationLive(false);startConversationLive(state.dmPeerId);refreshConversationNow();}else renderMessages({refresh:true});}});
 window.addEventListener('offline',()=>{stopConversationLive(false);updatePeerStatus('Offline');});
}
function notificationLabel(row){return ({like:'liked your post',comment:'commented on your post',follow:'started following you',message:'sent you a message',missed_call:'missed your audio call'})[row.event_type]||'sent you an update';}
async function renderNotifications(){
 const host=$('#notification-list');if(!host)return;
 if(!signed()){host.innerHTML='<div class="empty-state"><strong>Sign in to see notifications</strong>Likes, comments, follows and messages will appear here.</div>';return;}
 if(!live){host.innerHTML='<div class="empty-state"><strong>Notifications need the connected site</strong>This preview does not receive live community activity.</div>';return;}
 host.innerHTML='<div class="empty-state">Loading your notifications…</div>';
 const {data,error}=await supabase.from('notifications').select('id,actor_id,event_type,post_id,comment_id,message_id,created_at,read_at').eq('recipient_id',state.user.id).order('created_at',{ascending:false}).limit(100);
 if(error){host.innerHTML='<div class="empty-state"><strong>Notifications are not ready yet</strong>The notification database migration must be applied to this Ethiogram project.</div>';return;}
 state.notifications=data||[];
 const actorIds=[...new Set(state.notifications.map(n=>n.actor_id).filter(Boolean).filter(id=>!state.profiles.has(id)))];
 if(actorIds.length){const {data:profiles}=await supabase.from('profiles').select('id,display_name,username,avatar_path,created_at').in('id',actorIds);(profiles||[]).forEach(p=>state.profiles.set(p.id,p));}
 if(!state.notifications.length){host.innerHTML='<div class="empty-state"><strong>You’re all caught up</strong>New likes, comments, followers and messages will show up here.</div>';return;}
 host.innerHTML=state.notifications.map(n=>{const actor=profileOf(n.actor_id),label=notificationLabel(n),unread=!n.read_at;return `<button type="button" class="notification-item ${unread?'unread':''}" data-action="open-notification" data-id="${escapeHtml(n.id)}"><span class="notification-avatar">${avatarMarkup(actor)}</span><span class="notification-copy"><strong>${escapeHtml(actor.display_name||actor.username||'A member')}</strong> ${escapeHtml(label)}<time>${escapeHtml(stamp(n.created_at))}</time></span>${unread?'<span class="inbox-unread-count" aria-label="Unread">•</span>':''}</button>`;}).join('');
}
async function markNotificationRead(id){
 const row=state.notifications.find(n=>n.id===id);if(!row||row.read_at)return;
 const readAt=new Date().toISOString();const {error}=await supabase.from('notifications').update({read_at:readAt}).eq('id',id).eq('recipient_id',state.user.id).is('read_at',null);
 if(error){notice('Could not mark this notification as read.','error');return;}
 row.read_at=readAt;await refreshBadgeCounts();
}
async function openNotification(id){
 const row=state.notifications.find(n=>n.id===id);if(!row)return;await markNotificationRead(id);
 if(row.event_type==='message'&&row.actor_id){openDirectMessage(row.actor_id);return;}if(row.event_type==='missed_call'){nav('calls');return;}
 if(row.event_type==='follow'&&row.actor_id){openPublicProfile(row.actor_id);return;}
 nav('feed');if(row.post_id){requestAnimationFrame(()=>{const card=$(`[data-post="${CSS.escape(row.post_id)}"]`);card?.scrollIntoView({behavior:'smooth',block:'center'});});}
}

async function fetchDirectMessages(){
 if(!live||!state.user){state.dmRows=[];return;}
 const {data,error}=await supabase.from('direct_messages').select('id,sender_id,recipient_id,body,created_at').order('created_at',{ascending:false}).limit(200);
 if(error){notice('Could not load private messages: '+error.message,'error');return;}
 state.dmRows=data||[];
 const reads=await supabase.from('direct_message_reads').select('peer_id,last_read_at').eq('user_id',state.user.id);
 state.dmReadAt=new Map((reads.data||[]).map(r=>[r.peer_id,r.last_read_at]));
 const peerIds=[...new Set(state.dmRows.flatMap(r=>[r.sender_id,r.recipient_id]).filter(id=>id!==state.user.id&&!state.profiles.has(id)))];
 if(peerIds.length){const res=await supabase.from('profiles').select('id,display_name,username,bio,avatar_path,created_at,is_verified,role,last_seen_at').in('id',peerIds);(res.data||[]).forEach(p=>state.profiles.set(p.id,p));}
}
function directPeer(row){return row.sender_id===state.user?.id?row.recipient_id:row.sender_id;}
function isMessageUnread(row,peerId){if(!row||row.sender_id!==peerId||row.recipient_id!==state.user?.id)return false;const lastRead=state.dmReadAt.get(peerId);return !lastRead||new Date(row.created_at)>new Date(lastRead);}
function unreadIncomingCount(peerId){return state.dmRows.filter(row=>isMessageUnread(row,peerId)).length;}
function renderInbox(){
 const host=$('#message-inbox-list');if(!host)return;
 if(!signed()){host.innerHTML='<div class="empty-state"><strong>Sign in to message</strong>Private conversations are available to signed-in members.</div>';return;}
 if(!live){host.innerHTML='<div class="empty-state"><strong>Connect to use messages</strong>This preview does not send or store messages online.</div>';return;}
 const latest=new Map();for(const row of state.dmRows){const peer=directPeer(row);if(peer!==state.user.id&&!state.blocked.has(peer)&&!state.blockedBy.has(peer)&&!latest.has(peer))latest.set(peer,row);}
 const query=(state.dmQuery||'').trim().toLowerCase();
 const chats=[...latest.entries()].filter(([peer,row])=>{const profile=profileOf(peer);return !query||`${profile.display_name||''} ${profile.username||''} ${row.body||''}`.toLowerCase().includes(query);});
 if(!chats.length){host.innerHTML=query?'<div class="empty-state"><strong>No matching chats</strong>Try another name or message.</div>':'<div class="empty-state"><strong>No conversations yet</strong></div>';return;}
 host.innerHTML=chats.map(([peer,row])=>{const p=profileOf(peer),preview=`${row.sender_id===state.user.id?'You: ':''}${isVoiceMessage(row.body)?'Voice message':(row.body||'')}`,unread=unreadIncomingCount(peer);return `<button class="inbox-item ${state.dmPeerId===peer?'active':''} ${unread?'unread':''}" data-action="open-message" data-id="${escapeHtml(peer)}" aria-current="${state.dmPeerId===peer?'true':'false'}"><span class="inbox-avatar">${avatarMarkup(p)}<i class="inbox-presence-dot" aria-hidden="true"></i></span><span class="inbox-copy"><strong>${escapeHtml(p.display_name||p.username||'Member')}</strong><span class="inbox-preview">${escapeHtml(preview)}</span></span>${unread?`<span class="inbox-unread-count" aria-label="${unread} unread">${badgeText(unread)}</span>`:''}<time>${escapeHtml(stamp(row.created_at))}</time></button>`;}).join('');
}
async function markPeerMessagesRead(peerId){if(!live||!state.user||!peerId||peerId===state.user.id)return;const hasUnread=state.dmRows.some(row=>isMessageUnread(row,peerId));if(!hasUnread)return;const {data,error}=await supabase.rpc('mark_direct_messages_read',{p_peer_id:peerId});if(error){console.warn('Ethiogram read receipt not available:',error.message);return;}if(data)state.dmReadAt.set(peerId,data);await refreshBadgeCounts();}
function rememberMessageScroll(){const list=$('#message-list'),peer=state.dmPeerId;if(!list||!peer)return;const nearBottom=list.scrollHeight-list.scrollTop-list.clientHeight<72;state.dmScrollByPeer.set(peer,{top:list.scrollTop,nearBottom});}
function updatePeerStatus(text){const el=$('#peer-status');if(el)el.textContent=text;const dot=$('.thread-identity .peer-status-dot');if(dot)dot.classList.toggle('online',state.dmPresenceOnline);}
function updateLiveIndicators(){
 const channel=state.dmChannel,peer=state.dmPeerId;if(!channel||!peer)return;
 const presence=channel.presenceState?.()||{},entries=presence[peer]||[];
 state.dmPresenceOnline=entries.length>0;
 state.dmTyping=entries.some(entry=>entry?.typing===true);
 const when=state.peerLastSeen?new Date(state.peerLastSeen):null;
 const label=state.dmPresenceOnline?'Online':state.dmTyping?'Typing…':when&&!Number.isNaN(when.valueOf())?`Last seen ${relativeTime(when)}`:'Status unavailable';
 updatePeerStatus(label);
 const indicator=$('#typing-indicator');if(indicator){indicator.textContent=state.dmTyping?'typing…':'';indicator.hidden=!state.dmTyping;}
 for(const id of new Set(state.dmRows.map(directPeer))){const item=document.querySelector(`.inbox-item[data-id="${CSS.escape(id)}"] .inbox-presence-dot`);if(item)item.classList.toggle('online',id===peer&&state.dmPresenceOnline);}
}
function relativeTime(date){const seconds=Math.max(0,Math.floor((Date.now()-date.getTime())/1000));if(seconds<60)return 'just now';const minutes=Math.floor(seconds/60);if(minutes<60)return `${minutes}m ago`;const hours=Math.floor(minutes/60);if(hours<24)return `${hours}h ago`;return `${Math.floor(hours/24)}d ago`;}
async function touchPeerPresence(peerId){if(!live||!state.user||!peerId||peerId===state.user.id||!navigator.onLine)return;const {error}=await supabase.rpc('touch_direct_message_presence',{p_peer_id:peerId});if(error)console.warn('Chat presence heartbeat unavailable:',error.message);}
async function refreshPeerLastSeen(peerId){if(!live||!state.user||!peerId)return;const {data,error}=await supabase.rpc('get_direct_message_peer_last_seen',{p_peer_id:peerId});if(!error)state.peerLastSeen=data||null;}
async function handleTypingInput(){
 if(!state.dmChannel||!state.dmPeerId||!navigator.onLine)return;
 const now=Date.now();if(now-state.dmLastTypingSent>650){state.dmLastTypingSent=now;state.dmChannel.track({typing:true,seen_at:new Date().toISOString()}).catch(()=>{});}
 clearTimeout(state.dmTypingTimer);state.dmTypingTimer=setTimeout(()=>{if(state.dmChannel)state.dmChannel.track({typing:false,seen_at:new Date().toISOString()}).catch(()=>{});},1700);
}
function stopConversationLive(touchLastSeen=false){
 const peer=state.dmPeerId,channel=state.dmChannel;clearInterval(state.dmStatusTimer);clearInterval(state.dmRefreshTimer);clearTimeout(state.dmTypingTimer);state.dmStatusTimer=null;state.dmRefreshTimer=null;state.dmChannel=null;state.dmChannelKey=null;state.dmPresenceOnline=false;state.dmTyping=false;state.peerLastSeen=null;
 if(touchLastSeen&&peer)touchPeerPresence(peer);
 if(channel){try{channel.track({typing:false}).catch(()=>{});supabase.removeChannel(channel);}catch{}}
}
function startConversationLive(peerId){
 if(!live||!state.user||!peerId||peerId===state.user.id||!navigator.onLine)return;
 // Only subscribe after a real conversation exists. New chats become eligible immediately after their first sent message.
 if(!state.dmRows.some(row=>directPeer(row)===peerId))return;
 const key=[state.user.id,peerId].sort().join(':');if(state.dmChannelKey===key&&state.dmChannel)return;
 stopConversationLive(false);state.dmChannelKey=key;
 const topic=`ethiogram:dm:${key}`;
 const channel=supabase.channel(topic,{config:{private:true,presence:{key:state.user.id}}});state.dmChannel=channel;
 channel.on('presence',{event:'sync'},()=>updateLiveIndicators());
 channel.on('broadcast',{event:'call-signal'},({payload})=>handleVoiceCallSignal(payload,peerId));
 channel.on('postgres_changes',{event:'*',schema:'public',table:'direct_messages',filter:`recipient_id=eq.${state.user.id}`},()=>refreshConversationNow());
 channel.on('postgres_changes',{event:'*',schema:'public',table:'direct_messages',filter:`sender_id=eq.${state.user.id}`},()=>refreshConversationNow());
 channel.subscribe(async status=>{
  if(status==='SUBSCRIBED'){await channel.track({typing:false,seen_at:new Date().toISOString()});await touchPeerPresence(peerId);await refreshPeerLastSeen(peerId);updateLiveIndicators();}
  else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){if(callIsActive())endVoiceCall('failed','Connection lost. Reopen the chat and try again.',false);state.dmPresenceOnline=false;state.dmTyping=false;state.dmChannel=null;state.dmChannelKey=null;updatePeerStatus('Reconnecting…');try{supabase.removeChannel(channel);}catch{}setTimeout(()=>{if(state.screen==='messages'&&state.dmPeerId===peerId)startConversationLive(peerId);},2500);}
 });
 state.dmStatusTimer=setInterval(async()=>{if(state.screen!=='messages'||state.dmPeerId!==peerId)return;if(navigator.onLine&&document.visibilityState==='visible'){await touchPeerPresence(peerId);await refreshPeerLastSeen(peerId);updateLiveIndicators();}},30000);
 state.dmRefreshTimer=setInterval(()=>{if(state.screen==='messages'&&state.dmPeerId===peerId&&navigator.onLine&&document.visibilityState==='visible')refreshConversationNow();},12000);
}
const CALL_STATES_ACTIVE=new Set(['outgoing','incoming','connecting','connected']);
function callIsActive(){return CALL_STATES_ACTIVE.has(state.callState);} function cleanupCallingBatch(){ try{ stopCaptions(); }catch(e){} try{ closeGroupPeers(); }catch(e){} try{ if(sharingStream){ sharingStream.getTracks().forEach(t=>t.stop()); sharingStream=null; } }catch(e){} try{ if(callRecorder&&callRecorder.state==='recording') callRecorder.stop(); }catch(e){} }
// v59: flatten call video — no center frame/oval. Force rectangle fullscreen,
// hide avatar circle, pin zoom badge top-left. Runs on every panel show/layout.
function flattenCallVideoFrame(){
  try{
    const panel=document.querySelector('#voice-call-panel');
    if(!panel)return;
    ['#voice-call-local-video','#voice-call-remote-video'].forEach(sel=>{
      try{
        const v=document.querySelector(sel);
        if(!v)return;
        v.style.borderRadius='0';
        v.style.clipPath='none';
        v.style.webkitClipPath='none';
        v.style.webkitMask='none';
        v.style.mask='none';
        v.style.boxShadow='none';
        v.style.overflow='hidden';
      }catch{}
    });
    try{
      const av=document.querySelector('.voice-call-avatar');
      if(av){
        const anyVideo=panel.classList.contains('is-video')||!!(state.callVideoOn||state.callRemoteVideoOn);
        if(anyVideo){av.style.display='none';av.style.opacity='0';av.style.visibility='hidden';av.style.pointerEvents='none';}
        else{av.style.display='';av.style.opacity='';av.style.visibility='';av.style.pointerEvents='';}
      }
    }catch{}
    try{
      const z=document.querySelector('#voice-call-zoom');
      if(z&&!z.hidden){
        z.style.position='absolute';
        z.style.top='calc(112px + env(safe-area-inset-top))';
        z.style.left='12px';
        z.style.right='auto';
        z.style.bottom='auto';
        z.style.width='auto';
        z.style.height='auto';
        z.style.zIndex='8';
      }
    }catch{}
  }catch{}
}
/* v69 call diagnostics + TURN + retry (v69-call-diag) — free test TURN: openrelay.metered.ca (cost: free) */
function callDiag(){if(!state.callDiag)state.callDiag={ice:'idle',signaling:'idle',connection:'idle',lastError:'',retry:0,startedAt:0};return state.callDiag;}
async function ensureCallSessionFresh(){try{if(!live||typeof supabase==='undefined')return !!state.user;if(!state.user)return false;try{const {data}=await supabase.auth.getSession();const sess=data&&data.session;if(sess){state.user=sess.user;const now=Math.floor(Date.now()/1000);const exp=Number(sess.expires_at||0);if(exp&&exp-now<300){try{const {data:refreshed}=await supabase.auth.refreshSession();if(refreshed&&refreshed.session)state.user=refreshed.session.user;}catch(e){}}}else{try{const {data:refreshed}=await supabase.auth.refreshSession();if(refreshed&&refreshed.session)state.user=refreshed.session.user;else return false;}catch(e){return false;}}}catch(e){}return !!state.user;}catch(e){return !!state.user;}}
function setCallDiag(p){try{Object.assign(callDiag(),p||{});updateCallDiagUI();}catch(e){} try{console.log('[v69 call] diag',JSON.stringify(callDiag()));}catch(e){}}
function updateCallDiagUI(){try{const d=callDiag();const el=document.getElementById('voice-call-diag');if(el)el.hidden=true;try{const md=document.getElementById('call-more-detail');if(md){const active=callIsActive();md.hidden=!active;if(active)md.textContent='Connection: ICE '+d.ice+' \u00b7 '+d.signaling+(d.retry?' \u00b7 retry '+d.retry+'/3':'')+(d.lastError?' \u00b7 '+d.lastError:'');}}catch(e){}const show=callIsActive()&&(state.callState==='connecting'||state.callState==='incoming');const r=document.getElementById('voice-call-retry');const showRetry=show&&state.callState==='connecting'&&d.retry>=1;if(r&&showRetry)r.hidden=false;}catch(e){}}
function openCallMore(){try{const sh=document.getElementById('call-more-sheet');if(!sh)return;sh.hidden=false;updateCallDiagUI();try{sh.querySelector('.call-more-x')?.focus({preventScroll:true});}catch(e){}}catch(e){}}
function closeCallMore(){try{const sh=document.getElementById('call-more-sheet');if(sh)sh.hidden=true;}catch(e){}}
/* v69 DB-persisted signaling (v69-db-poll, v69-resend-offer) — offer/answer/candidates persisted to call_signals table + Realtime; 2s DB poll until Connected; caller re-sends local offer when have-local-offer; falls back to Realtime+resend if table not yet migrated */
function v69SignalKey(p){try{const s=p&&p.sdp&&p.sdp.sdp?String(p.sdp.sdp).slice(0,120):'';const c=p&&p.candidate&&p.candidate.candidate?String(p.candidate.candidate).slice(0,80):'';return String(p&&p.type||'')+'|'+String(p&&p.callId||'')+'|'+String(p&&p.from||'')+'|'+s+'|'+c+'|'+String(p&&p.reason||'');}catch(e){return 'err';}}
function v69MarkProcessed(p){try{if(!state.__callSignalProcessed)state.__callSignalProcessed=new Set();state.__callSignalProcessed.add(v69SignalKey(p));if(state.__callSignalProcessed.size>300){const a=[...state.__callSignalProcessed];state.__callSignalProcessed.clear();a.slice(-150).forEach(function(k){state.__callSignalProcessed.add(k);});}}catch(e){}}
function v69WasProcessed(p){try{return !!state.__callSignalProcessed&&state.__callSignalProcessed.has(v69SignalKey(p));}catch(e){return false;}}
async function persistCallSignal(peer,type,id,extra){/* v69-db-persist */ try{if(!live||!state.user||!id||!peer||state.__callSignalsTableMissing)return false; if(typeof supabase==='undefined')return false; const payload=Object.assign({},extra||{}); const row={call_id:id,from_user:state.user.id,to_user:peer,sig_type:type,payload:payload}; const res=await supabase.from('call_signals').insert(row); if(res&&res.error){const msg=String(res.error.message||res.error.code||''); if(/call_signals|PGRST205|42P01|relation .*does not exist|Could not find the table/i.test(msg)){try{state.__callSignalsTableMissing=true;}catch(e){} try{console.warn('[v69 call] call_signals table missing, Realtime+resend fallback');}catch(e){}} return false;} return true;}catch(e){try{const m=String(e&&e.message||e||''); if(/call_signals|does not exist/i.test(m))state.__callSignalsTableMissing=true;}catch(_){} return false;}}
async function pollCallSignalsDB(){/* v69-db-poll */ if(!live||!state.user||!state.callId||!state.callPeerId||!navigator.onLine)return; if(!callIsActive())return; if(state.__callSignalsTableMissing)return; if(typeof supabase==='undefined')return; try{const since=state.__callSignalsSince||(Date.now()-15000); const sinceIso=new Date(since).toISOString(); const out=await supabase.from('call_signals').select('id,from_user,to_user,sig_type,payload,created_at').eq('call_id',state.callId).gte('created_at',sinceIso).order('created_at',{ascending:true}).limit(100); const data=out?out.data:null; const error=out?out.error:null; if(error){const msg=String(error.message||error.code||''); if(/call_signals|PGRST205|42P01|relation .*does not exist|Could not find the table/i.test(msg)){state.__callSignalsTableMissing=true; try{console.warn('[v69 call] poll: table missing, fallback');}catch(e){}} return;} if(!data||!data.length)return; if(!state.__callSignalsSeen)state.__callSignalsSeen=new Set(); for(const row of data){if(state.__callSignalsSeen.has(row.id))continue; state.__callSignalsSeen.add(row.id); if(row.from_user===state.user.id)continue; if(row.to_user!==state.user.id)continue; if(row.from_user!==state.callPeerId)continue; const at=row.created_at?Date.parse(row.created_at):Date.now(); const payload=(row.payload&&typeof row.payload==='object')?row.payload:{}; const p=Object.assign({},payload,{type:row.sig_type,callId:state.callId,from:row.from_user,to:row.to_user,at:isNaN(at)?Date.now():at}); if(v69WasProcessed(p))continue; v69MarkProcessed(p); try{await handleVoiceCallSignal(p,row.from_user);}catch(e){} if(!callIsActive())return;}}catch(e){try{console.warn('[v69 call] poll failed',e);}catch(_){}}}
function stopCallSignalsPolling(){try{clearInterval(state.__callSignalsPollTimer);}catch(e){}state.__callSignalsPollTimer=null;state.__callSignalsSeen=null;state.__callSignalsSince=0;}
function startCallSignalsPolling(){try{if(!state.callId)return; if(state.__callSignalsPollTimer)return; state.__callSignalsSince=Date.now()-15000; if(!state.__callSignalsSeen)state.__callSignalsSeen=new Set(); try{console.log('[v69 call] v69-db-poll start call='+state.callId);}catch(e){} state.__callSignalsPollTimer=setInterval(function(){if(!callIsActive()||!state.callId){stopCallSignalsPolling();return;} pollCallSignalsDB().catch(function(){});},2000); try{pollCallSignalsDB().catch(function(){});}catch(e){}}catch(e){}}
async function resendLocalOfferIfNeeded(){/* v69-resend-offer */ try{if(state.callRole!=='caller')return false; if(state.callState!=='connecting')return false; const pc=state.callPc; if(!pc||pc.connectionState==='closed')return false; if(pc.remoteDescription)return false; if(pc.signalingState!=='have-local-offer')return false; const ld=pc.localDescription; if(!ld||ld.type!=='offer')return false; const peer=state.callPeerId; if(!peer||!state.callId)return false; try{console.log('[v69 call] v69-resend-offer peer='+peer);}catch(e){} try{setCallDiag({signaling:'have-local-offer-resend'});}catch(e){} const ok=await sendVoiceCallSignal(peer,'offer',state.callId,{sdp:ld.toJSON?ld.toJSON():ld}); return !!ok;}catch(e){return false;}}
function stopCallOfferResendLoop(){try{clearInterval(state.__callResendTimer);}catch(e){}state.__callResendTimer=null;}
function startCallOfferResendLoop(){try{if(state.callRole!=='caller')return; if(state.__callResendTimer)return; try{console.log('[v69 call] v69-resend-offer-loop start');}catch(e){} state.__callResendTimer=setInterval(function(){if(!callIsActive()||state.callState!=='connecting'||state.callRole!=='caller'){stopCallOfferResendLoop();return;} resendLocalOfferIfNeeded().catch(function(){});},2000);}catch(e){}}
function clearCallConnectingTimeout(){try{clearTimeout(state.__connectTimeout);}catch(e){}try{clearTimeout(state.__iceRetryTimer);}catch(e){}state.__connectTimeout=null;state.__iceRetryTimer=null;}
function startCallConnectingTimeout(peer){clearCallConnectingTimeout();const d=callDiag();d.startedAt=Date.now();d.retry=0;try{d.signaling='joined';}catch(e){}updateCallDiagUI();try{console.log('[v69 call] v69-15s-timeout armed 15s+3 backoff peer='+peer);}catch(e){}state.__connectTimeout=setTimeout(function(){if(state.callState!=='connecting'&&state.callState!=='outgoing')return;const dd=callDiag();const pc=state.callPc;const ice=pc?pc.iceConnectionState:'no-pc';const conn=pc?pc.connectionState:'no-pc';dd.lastError='v69-15s-timeout ICE:'+ice+' conn:'+conn;updateCallDiagUI();try{console.log('[v69 call] 15s timeout v69-ice-retry-3',dd);}catch(e){}try{const r=document.getElementById('voice-call-retry');if(r)r.hidden=false;}catch(e){}try{showCallPanel(state.callState==='connected'?'Connected':'Connecting\u2026','Still connecting after 15s \u2014 ICE:'+ice+' \u00b7 '+conn+'. Tap Retry.');}catch(e){}if(dd.retry<3){try{if(pc&&pc.restartIce)pc.restartIce();}catch(e){}dd.retry++;updateCallDiagUI();try{renegotiateCall().catch(function(){});}catch(e){}state.__connectTimeout=setTimeout(function(){if(state.callState==='connected')return;const p2=state.callPc;const ice2=p2?p2.iceConnectionState:'no-pc';dd.lastError='retry '+dd.retry+' ICE:'+ice2;updateCallDiagUI();try{console.log('[v69 call] backoff retry',dd.retry,'ICE',ice2);}catch(e){}if(dd.retry<3){try{if(p2&&p2.restartIce)p2.restartIce();}catch(e){}dd.retry++;updateCallDiagUI();try{renegotiateCall().catch(function(){});}catch(e){}return;}try{const r2=document.getElementById('voice-call-retry');if(r2)r2.hidden=false;}catch(e){}},4000);}},15000);}
function retryCallConnecting(){try{const d=callDiag();d.retry=0;d.lastError='';updateCallDiagUI();const r=document.getElementById('voice-call-retry');if(r)r.hidden=true;const peer=state.callPeerId;const pc=state.callPc;try{startCallSignalsPolling();}catch(e){} if(pc&&pc.connectionState!=='closed'){try{pc.restartIce?.();}catch(e){} try{resendLocalOfferIfNeeded().catch(()=>{});}catch(e){} try{startCallOfferResendLoop();}catch(e){} try{renegotiateCall().catch(()=>{});}catch(e){} startCallConnectingTimeout(peer);} else if(state.callState==='connecting'&&peer){createCallPc(peer).then(async()=>{try{const o=await state.callPc.createOffer({iceRestart:true});await state.callPc.setLocalDescription(o);await sendVoiceCallSignal(peer,'offer',state.callId,{sdp:state.callPc.localDescription?.toJSON?.()||state.callPc.localDescription});try{startCallSignalsPolling();}catch(e){}try{startCallOfferResendLoop();}catch(e){}}catch(e){setCallDiag({lastError:String(e?.name||e||'retry-failed')});}}).catch(e=>{setCallDiag({lastError:String(e?.name||e||'retry-failed')});});} }catch(e){setCallDiag({lastError:String(e?.name||e||'retry-error')});}}

/* v77 extras: profile people, calling, messaging */
let callFilterMode='all';
function setCallFilter(m){callFilterMode=m;try{document.getElementById('call-filter-all')?.classList.toggle('active',m==='all');document.getElementById('call-filter-missed')?.classList.toggle('active',m==='missed');}catch(e){}renderCalls();}
function favoritesKey(){return 'ethiogram_call_favorites_'+(state.user?state.user.id:'guest');}
function loadFavorites(){try{return JSON.parse(localStorage.getItem(favoritesKey())||'[]');}catch(e){return [];}}
function saveFavorites(list){try{localStorage.setItem(favoritesKey(),JSON.stringify(list.slice(0,10)));}catch(e){}}
function toggleFavorite(peer){const list=loadFavorites();const i=list.indexOf(peer);if(i>=0)list.splice(i,1);else list.unshift(peer);saveFavorites(list);renderCalls();}
function renderFavoritesHost(){const host=document.getElementById('call-favorites'); if(!host) return; const favs=loadFavorites(); if(!favs.length){host.innerHTML='';return;} host.innerHTML='<div class="fav-row">'+favs.map(pid=>{const pp=profileOf(pid);const name=escapeHtml(pp.display_name||pp.username||'Member');return `<div class="fav-chip">${avatarMarkup(pp)}<span>${name}</span><button type="button" class="call-icon-btn" data-action="call-peer" data-id="${escapeHtml(pid)}" aria-label="Call ${name}">Call</button><button type="button" class="text-button" data-action="call-fav-toggle" data-id="${escapeHtml(pid)}" title="Remove favourite">✕</button></div>`;}).join('')+'</div>';}
function openProfilePeople(kind){
  let targetId=state.profileTargetId||state.user?.id;
  let title=kind==='followers'?'Followers':'Following';
  const dlg=document.getElementById('profile-people-dialog'); const tit=document.getElementById('profile-people-title'); const list=document.getElementById('profile-people-list');
  if(!dlg||!list) {setProfileTab('friends');return;}
  if(tit) tit.textContent=title+' - '+(profileOf(targetId).display_name||profileOf(targetId).username||'');
  list.innerHTML='<p class="muted">Loading…</p>';
  try{dlg.showModal();}catch(e){dlg.setAttribute('open','');}
  (async()=>{
    let ids=[];
    if(live){try{ if(kind==='followers'){const r=await supabase.from('follows').select('follower_id').eq('followed_id',targetId);ids=(r.data||[]).map(x=>x.follower_id);}else{const r=await supabase.from('follows').select('followed_id').eq('follower_id',targetId);ids=(r.data||[]).map(x=>x.followed_id);}const extra=ids.filter(pid=>!state.profiles.has(pid));if(extra.length){const res=await supabase.from('profiles').select('id,display_name,username,avatar_path').in('id',extra);(res.data||[]).forEach(pp=>state.profiles.set(pp.id,pp));}}catch(e){}}
    else { if(kind==='following') ids=[...state.following]; }
    if(!ids.length){list.innerHTML='<div class="empty-state"><strong>No '+(kind==='followers'?'followers':'following')+' yet</strong></div>';return;}
    list.innerHTML=ids.map(pid=>{const pp=profileOf(pid);const name=escapeHtml(pp.display_name||pp.username||'Member');return `<div class="friend-row">${avatarMarkup(pp)}<button type="button" class="profile-name-link" data-action="open-profile" data-id="${escapeHtml(pid)}">${name}</button><span class="author-handle">@${escapeHtml(pp.username||'member')}</span><button type="button" class="button button-secondary" data-action="follow" data-id="${escapeHtml(pid)}">${state.following.has(pid)?'Following':'Follow'}</button></div>`;}).join('');
  })();
}
function deleteAlbum(id){const uid=state.user?.id;if(!uid)return;saveAlbums(uid,loadAlbums(uid).filter(x=>x.id!==id));notice('Album deleted.','success');renderProfilePosts();}
async function openCallLinkDialog(){let linkUrl=state.callId?(location.origin+location.pathname+'#call='+state.callId):(location.origin+location.pathname+'#call='); const inp=document.getElementById('call-link-input'); if(inp) inp.value=linkUrl; const dlg=document.getElementById('call-link-dialog'); try{dlg.showModal();}catch(e){dlg.setAttribute('open','');}}
function inviteMidCall(){ if(!callIsActive()||state.callState!=='connected'){notice('Connect the call first, then invite.','error');return;} const pics=[...state.profiles.values()].filter(pp=>state.user&&pp.id!==state.user.id&&pp.id!==state.callPeerId&&!state.callPeers.has(pp.id)).slice(0,20); let pick; try{pick=prompt('Invite who? Type number:\n'+pics.map((pp,i)=>(i+1)+'. '+(pp.display_name||pp.username)).join('\n'));}catch(e){pick=null;} if(!pick)return; const target=pics[parseInt(pick,10)-1]; if(!target){notice('Pick a number from the list.','error');return;} if(typeof addGroupParticipant==='function') addGroupParticipant(target.id); notice('Inviting '+(target.display_name||target.username||'member'),'success');}
let _blurOn=false,_beautyOn=false;
function toggleCallBlur(){_blurOn=!_blurOn;const bar=document.getElementById('call-blur-bar');if(bar){const b=bar.querySelector('[data-action="call-blur-toggle"]');if(b)b.textContent=_blurOn?'Background: Blurred':'Background: Natural';}const lv=document.getElementById('voice-call-local-video');if(lv){lv.style.filter=_blurOn?'blur(6px) brightness(1.05)':'none';}notice(_blurOn?'Background blurred.':'Background natural.','success');}
function toggleBeauty(){_beautyOn=!_beautyOn;const lv=document.getElementById('voice-call-local-video');if(lv){lv.style.filter=(_blurOn?'blur(6px) ':'')+(_beautyOn?'brightness(1.15) saturate(1.2)':'');}const btn=document.querySelector('[data-action="call-beauty-toggle"]');if(btn)btn.textContent=_beautyOn?'Beauty: on':'Beauty: off';}
function toggleInCallChat(){const box=document.getElementById('call-inchat');if(box)box.hidden=!box.hidden;}
function sendInCallMessage(){const inp=document.getElementById('call-inchat-input');const txt=(inp?.value||'').trim();if(!txt)return;const host=document.getElementById('call-inchat-list');if(host){const d=document.createElement('div');d.className='call-inchat-bubble mine';d.textContent=txt;host.appendChild(d);}if(inp)inp.value='';try{const peer=state.callPeerId;if(peer)sendVoiceCallSignal(peer,'inchat',state.callId,{text:txt});}catch(e){}}
function sendCallReaction(emoji){const host=document.getElementById('call-floating-reactions');if(host){const s=document.createElement('span');s.textContent=emoji;s.className='floating-react';host.appendChild(s);setTimeout(()=>s.remove(),1200);}try{const peer=state.callPeerId;if(peer)sendVoiceCallSignal(peer,'reaction',state.callId,{emoji});}catch(e){}}
let _waitingIncoming=null;
function acceptWaitingCall(){if(_waitingIncoming){const {peer,callId}=_waitingIncoming;_waitingIncoming=null;hideWaiting();showIncomingCallUI(peer,callId);}else notice('No waiting call.');}
function declineWaitingCall(){if(_waitingIncoming){const {peer,callId}=_waitingIncoming;_waitingIncoming=null;hideWaiting();sendVoiceCallSignal(peer,'decline',callId,{reason:'declined'});notice('Waiting call declined.','success');}}
function hideWaiting(){const w=document.getElementById('call-waiting');if(w)w.hidden=true;}
function showWaiting(peer,callId){_waitingIncoming={peer,callId};const w=document.getElementById('call-waiting');const t=document.getElementById('call-waiting-text');if(t)t.textContent=(profileOf(peer).display_name||profileOf(peer).username||'Someone')+' is waiting to join…';if(w)w.hidden=false;}
async function openPrecall(peerId){
  const dlg=document.getElementById('precall-dialog'); try{dlg.showModal();}catch(e){dlg.setAttribute('open','');}
  const vid=document.getElementById('precall-video'); const micSel=document.getElementById('precall-mic'); const spkSel=document.getElementById('precall-speaker'); const camSel=document.getElementById('precall-camera');
  try{ if(micSel&&navigator.mediaDevices?.enumerateDevices){const devs=await navigator.mediaDevices.enumerateDevices();const mics=devs.filter(d=>d.kind==='audioinput');const cams=devs.filter(d=>d.kind==='videoinput');if(micSel)micSel.innerHTML=mics.map((d,i)=>`<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.label||'Microphone '+(i+1))}</option>`).join('')||'<option value="">Default microphone</option>';if(camSel)camSel.innerHTML=cams.map((d,i)=>`<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.label||'Camera '+(i+1))}</option>`).join('')||'<option value="">Front camera</option>';if(spkSel)spkSel.innerHTML='<option value="">Default speaker</option>';}}catch(e){}
  let stream=null;
  try{stream=await navigator.mediaDevices.getUserMedia({video:true,audio:true});if(vid)vid.srcObject=stream;}catch(e){if(vid)vid.src=''; notice('Camera preview unavailable - you can still start an audio call.','error');}
  const startBtn=document.getElementById('precall-start'); const toggleBtn=document.getElementById('precall-toggle-video'); const flipBtn=document.getElementById('precall-flip');
  const stopPrev=()=>{try{stream?.getTracks().forEach(t=>t.stop());}catch(e){} if(vid)vid.srcObject=null;};
  if(startBtn) startBtn.onclick=()=>{stopPrev(); try{dlg.close();}catch(e){dlg.removeAttribute('open');} if(peerId)startVoiceCall(peerId);};
  if(toggleBtn) toggleBtn.onclick=()=>{try{const vt=stream?.getVideoTracks()[0]; if(vt){vt.enabled=!vt.enabled; toggleBtn.textContent=vt.enabled?'Turn video off':'Turn video on';}}catch(e){}};
  if(flipBtn) flipBtn.onclick=async()=>{try{stream?.getVideoTracks().forEach(t=>t.stop()); stream=await navigator.mediaDevices.getUserMedia({video:true,audio:true}); if(vid)vid.srcObject=stream;}catch(e){}};
}
function toggleLowBandwidth(){const s=loadCallSettings();s.lowBandwidth=!s.lowBandwidth;saveCallSettings(s);const btn=document.querySelector('[data-action="call-lowband-toggle"]');if(btn)btn.setAttribute('aria-pressed',String(s.lowBandwidth));if(s.lowBandwidth){try{if(state.callVideoOn)toggleCallVideo();}catch(e){}try{applyCallAutoQuality('360p','lowband');}catch(e){}notice('Low-bandwidth mode ON - video off, 360p.','success');}else{notice('Low-bandwidth mode OFF.','success');}}
async function routeBluetooth(){try{const aud=document.getElementById('voice-call-remote'); if(aud&&aud.setSinkId){try{const devs=await navigator.mediaDevices.enumerateDevices();const bt=devs.find(d=>d.kind==='audiooutput'&&(d.label||'').toLowerCase().match(/bluetooth|headset|earbud/));if(bt){await aud.setSinkId(bt.deviceId);notice('Routed to Bluetooth headset: '+bt.label,'success');}else notice('No Bluetooth headset found - speaker stays on. On Galaxy, connect headset first, then tap again.','error');}catch(e){notice('Could not switch to Bluetooth: '+(e.name||'unsupported'),'error');}}else notice('Bluetooth routing is not supported in this WebView - use your phone speaker controls.','error');}catch(e){}}
document.addEventListener('click', e=>{
  const b=e.target.closest&&e.target.closest('button'); if(!b) return;
  if(b.id==='call-link-create'){openCallLinkDialog();return;}
  if(b.id==='precall-settings-open'){openPrecall(state.user?state.user.id:'');return;}
  if(b.id==='call-link-copy'){const inp=document.getElementById('call-link-input'); if(inp){try{navigator.clipboard.writeText(inp.value);notice('Call link copied.','success');}catch(err){inp.select();notice('Link: '+inp.value,'error');}}return;}
  if(b.id==='call-link-share-native'){const inp=document.getElementById('call-link-input'); const url=inp?inp.value:''; if(navigator.share){navigator.share({title:'Join my Ethiogram call',url}).catch(()=>{});} else {try{navigator.clipboard.writeText(url);notice('Link copied.','success');}catch(err){notice(url,'error');}}return;}
  if(b.id==='call-link-stop'){notice('Call link stopped. New link will be created next call.','success'); const d=document.getElementById('call-link-dialog'); try{d.close();}catch(err){d.removeAttribute('open');} return;}
  if(b.id==='call-forward-save'){const s=loadCallSettings(); s.forwardMode=document.getElementById('call-forward-mode')?.value||'off'; s.forwardTo=document.getElementById('call-forward-user')?.value||''; saveCallSettings(s); notice('Forwarding saved.','success'); return;}
  if(b.id==='call-relay-save'){const s=loadCallSettings(); s.relayMode=document.getElementById('call-relay-mode')?.value||'auto'; saveCallSettings(s); notice('Connection mode saved: '+s.relayMode,'success'); return;}
  if(b.id==='call-ringtone-select'||b.id==='call-vibrate-toggle'||b.id==='call-lowband-toggle-setting'){const s=loadCallSettings(); s.ringtone=document.getElementById('call-ringtone-select')?.value||'default'; s.vibrate=document.getElementById('call-vibrate-toggle')?.checked!==false; s.lowBandwidth=document.getElementById('call-lowband-toggle-setting')?.checked||false; saveCallSettings(s); if(s.lowBandwidth){try{applyCallAutoQuality('360p','lowband');}catch(err){}} notice('Call settings saved.','success'); return;}
});
function showCallRating(summary,quality){
  const dlg=document.getElementById('call-rating-dialog'); const title=document.getElementById('call-rating-title'); const sum=document.getElementById('call-rating-summary');
  if(title)title.textContent=summary||'Call ended';
  if(sum)sum.textContent=(quality||'');
  try{dlg.showModal();}catch(e){dlg.setAttribute('open','');}
  let chosen=0;
  const stars=dlg.querySelectorAll('[data-stars]');
  stars.forEach(b=>{b.textContent='☆';b.onclick=()=>{chosen=parseInt(b.dataset.stars,10);stars.forEach(x=>x.textContent=parseInt(x.dataset.stars,10)<=chosen?'★':'☆');};});
  const save=document.getElementById('call-rating-save');
  if(save)save.onclick=()=>{try{const note=document.getElementById('call-rating-note')?.value||'';const key='ethiogram_call_rating_'+(state.user?state.user.id:'guest');const list=JSON.parse(localStorage.getItem(key)||'[]');list.push({stars:chosen,note,at:new Date().toISOString(),summary});localStorage.setItem(key,JSON.stringify(list.slice(-20)));}catch(e){}try{dlg.close();}catch(e){dlg.removeAttribute('open');}notice(chosen?('Thanks - rated '+chosen+'/5'):'Feedback saved.','success');};
}
/* messaging extras */
let chatSelected=new Set();
function chatLockKey(peer){return 'ethiogram_chat_lock_'+(state.user?state.user.id:'guest')+'_'+peer;}
function isChatLocked(peer){try{return JSON.parse(localStorage.getItem(chatLockKey(peer))||'null')!==null;}catch(e){return false;}}
async function lockChat(){
  const peer=state.dmPeerId; if(!peer){notice('Open a chat first.','error');return;}
  let pin=''; try{pin=prompt('Set a 4-8 digit PIN to lock this chat (stored only on this phone). Cancel to remove lock.');}catch(e){pin=null;}
  if(pin===null){ try{localStorage.removeItem(chatLockKey(peer));}catch(e){} notice('Chat lock removed.','success'); return;}
  pin=(pin||'').trim(); if(!/^\d{4,8}$/.test(pin)){notice('PIN must be 4-8 digits.','error');return;}
  try{localStorage.setItem(chatLockKey(peer),JSON.stringify({pin,at:Date.now()}));notice('Chat locked. Reopen it and enter the PIN.','success');}catch(e){notice('Could not lock chat.','error');} renderMessages();
}
function unlockChat(peer){
  let pin=''; try{pin=prompt('Enter PIN to unlock this chat');}catch(e){pin=null;}
  if(pin===null) return false;
  try{const rec=JSON.parse(localStorage.getItem(chatLockKey(peer))||'null'); if(rec&&rec.pin===String(pin).trim()){notice('Chat unlocked for this session.','success');return true;} notice('Wrong PIN.','error'); return false;}catch(e){return false;}
}
async function exportChat(){
  const peer=state.dmPeerId; if(!peer){notice('Open a chat first.','error');return;}
  if(isChatLocked(peer)){ if(!unlockChat(peer)) return; }
  const rows=state.dmRows.filter(r=>(r.sender_id===state.user.id&&r.recipient_id===peer)||(r.sender_id===peer&&r.recipient_id===state.user.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  if(!rows.length){notice('No messages to export.','error');return;}
  const peerName=profileOf(peer).display_name||profileOf(peer).username||peer;
  const text='Ethiogram chat with '+peerName+'\nExported '+new Date().toLocaleString()+'\n\n'+rows.map(r=>`[${new Date(r.created_at).toLocaleString()}] ${(r.sender_id===state.user.id?'Me':peerName)}: ${r.body}`).join('\n');
  const blob=new Blob([text],{type:'text/plain'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='ethiogram-chat-'+peerName.replace(/\s+/g,'-')+'.txt'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),2000);
  notice('Chat exported as text (PDF needs a browser print).','success');
}
function cycleWallpaper(){
  const layout=document.querySelector('.messages-layout'); if(!layout){notice('Open chat first.','error');return;}
  const themes=['','wallpaper-blue','wallpaper-green','wallpaper-dark']; let idx=parseInt(layout.dataset.wallpaper||'0',10); idx=(idx+1)%themes.length; layout.dataset.wallpaper=idx;
  layout.classList.remove('wallpaper-blue','wallpaper-green','wallpaper-dark');
  if(themes[idx]) layout.classList.add(themes[idx]);
  try{localStorage.setItem('ethiogram_wallpaper_'+(state.user?state.user.id:'guest'),themes[idx]);}catch(e){}
  notice('Wallpaper updated.','success');
}
function cycleChatFont(){
  const list=document.getElementById('message-list'); if(!list){notice('Open chat first.','error');return;}
  let sz=parseInt(list.dataset.font||'16',10); sz=sz>=20?14:sz+2; list.dataset.font=sz; list.style.fontSize=sz+'px';
  try{localStorage.setItem('ethiogram_chatfont_'+(state.user?state.user.id:'guest'),String(sz));}catch(e){}
  notice('Chat font size: '+sz+'px','success');
}
function openGifPicker(){
  // v79 honest: no GIF API key configured — do not fake-send emoji as GIF.
  notice('GIF picker needs a GIF API key (GIPHY/Tenor) — not configured yet. No GIF was sent.','error');
}
function toggleTranslate(){
  // v79 honest: translation API not configured. Show info, never fake a translation.
  try{const d=document.getElementById('chat-info-dialog');const t=document.getElementById('chat-info-title');const b=document.getElementById('chat-info-body');if(t)t.textContent='Translate';if(b)b.textContent='Translation needs a translation API (e.g. Google Translate API key) — not configured in this build. No text was translated. On-device dictionary is not included. Owner: add API key in Supabase/config to enable.';if(d&&!d.open)d.showModal();}catch(e){notice('Translation needs an API key — not configured.','error');}
}
function createHomeShortcut(){
  const peer=state.dmPeerId; const name=peer?(profileOf(peer).display_name||'Chat'):'Ethiogram Chat';
  const url=location.href;
  if(navigator.share){navigator.share({title:'Ethiogram - '+name,url}).then(()=>notice('Home shortcut shared - add to Home screen.','success')).catch(()=>{try{navigator.clipboard.writeText(url);notice('Link copied - long-press Home, add shortcut.','success');}catch(e){notice('Link: '+url,'error');}});}
  else {try{navigator.clipboard.writeText(url);notice('Link copied - add it to Home as a shortcut.','success');}catch(e){notice(url,'error');}}
}
async function bulkDeleteSelected(){
  if(!chatSelected.size){notice('Select messages first: tap-select or swipe.','error');return;}
  const peer=state.dmPeerId; if(!peer){notice('Open chat first.','error');return;}
  const rows=[...chatSelected];
  try{ for(const id of rows){ const i=state.dmRows.findIndex(r=>r.id===id); if(i>=0) state.dmRows.splice(i,1);} }catch(e){}
  chatSelected.clear(); updateSelectionBar();
  let serverOk=0;
  if(live){ try{ const {error}=await supabase.from('direct_messages').delete().in('id',rows); if(error) throw error; serverOk=rows.length; }catch(e){ notice('Deleted on this device only — server delete failed: '+(e.message||'network'),'error'); renderMessages(); return; } }
  notice('Deleted '+rows.length+' message(s).','success'); renderMessages();
}
function clearSelection(){chatSelected.clear();updateSelectionBar();}
function updateSelectionBar(){const bar=document.getElementById('chat-selection-bar'); const cnt=document.getElementById('chat-selection-count'); if(bar){bar.hidden=chatSelected.size===0;} if(cnt)cnt.textContent=chatSelected.size+' selected';}
function toggleMsgSelect(id){ if(chatSelected.has(id)) chatSelected.delete(id); else chatSelected.add(id); updateSelectionBar(); try{document.querySelectorAll(`[data-mid="${CSS.escape(id)}"]`).forEach(el=>el.classList.toggle('selected',chatSelected.has(id)));}catch(e){} }


/* v79 long-press wiring: 500ms hold or right-click opens the message sheet. Swipe-to-reply removed (was writing to the wrong scope). */
try{
  let _pressTimer=null; let _pressEl=null; let _pressFired=false;
  document.addEventListener('pointerdown', e=>{
    const b=e.target.closest && e.target.closest('.message-bubble'); if(!b) return;
    if(e.target.closest && e.target.closest('audio,video,button,a')) return;
    _pressEl=b; _pressFired=false; _pressTimer=setTimeout(()=>{ _pressFired=true; try{ openMsgMenu(b); }catch(err){} try{navigator.vibrate&&navigator.vibrate(30);}catch(_e){} },500);
  }, true);
  document.addEventListener('pointerup', ()=>{clearTimeout(_pressTimer);}, true);
  document.addEventListener('pointermove', ()=>{clearTimeout(_pressTimer);}, true);
  document.addEventListener('contextmenu', e=>{
    const b=e.target.closest && e.target.closest('.message-bubble'); if(!b) return;
    e.preventDefault(); try{ openMsgMenu(b); }catch(err){}
  }, true);
}catch(e){}
function openMsgMenu(bubble){
  // v79: delegate to the bottom sheet inside the messaging batch (has meta/reply scope).
  try{ if(window.__chat79 && window.__chat79.openMsgSheet){ window.__chat79.openMsgSheet(bubble); return; } }catch(e){}
  const mid=bubble && bubble.dataset ? bubble.dataset.mid : null; if(mid) toggleMsgSelect(mid);
}
function setVoiceSpeed(audioEl, rate){
  try{audioEl.playbackRate=rate; notice('Voice speed: '+rate+'x','success');}catch(e){}
}
function toggleVoiceTranscript(audioEl){
  const bodyEl=audioEl.closest('.message-bubble')?.querySelector('.voice-transcript');
  if(bodyEl && !bodyEl.hidden) {bodyEl.hidden=true; return;}
  const done=()=>{
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){ notice('Transcript needs SpeechRecognition (not in this WebView). Ask owner to enable on a phone with Google voice.','error'); return; }
    notice('Listening for transcript… speak when prompted.','success');
    try{ const rec=new SR(); rec.lang='en-US'; rec.interimResults=false; rec.onresult=e=>{ const txt=e.results[0][0].transcript; const bubble=audioEl.closest('.message-bubble'); if(bubble){ let te=bubble.querySelector('.voice-transcript'); if(!te){ te=document.createElement('div'); te.className='voice-transcript'; bubble.appendChild(te);} te.hidden=false; te.textContent='Transcript: '+txt; } }; rec.onerror=()=>notice('Transcript failed - try again or use a browser with voice typing.','error'); rec.start(); }catch(e){ notice('Transcript not supported here.','error'); }
  };
  done();
}

function showCallPanel(label,detail=''){
 const panel=$('#voice-call-panel');if(!panel)return;panel.hidden=false;document.body.classList.add('call-active');
 try{$('#voice-call-state').textContent=label;$('#voice-call-detail').textContent=detail;}catch{};try{updateCallDiagUI();}catch(e){}
 const peer=state.callPeerId?profileOf(state.callPeerId):null;
 try{$('#voice-call-person').textContent=peer?.display_name||peer?.username||'Private audio call';}catch{}
 try{$('#voice-call-initials').textContent=peer?initials(peer):'E';}catch{}
 try{const img=$('#voice-call-avatar-img');if(img){const url=peer&&peer.avatar_path?publicMediaUrl(peer.avatar_path):'';img.src=url||'';img.hidden=!url;if(url)$('#voice-call-initials').style.display='none';else $('#voice-call-initials').style.display='';}}catch{}
 const ICONS={mic:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4"/></svg>',micOff:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4M3 3l18 18"/></svg>',speaker:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',video:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m22 8-6 4 6 4V8Z"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>',switch:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M21 3l-6 6M8 21H3v-5M3 21l6-6"/><path d="M15 7 3 19M9 17l12-12"/></svg>',swap:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4"/></svg>',phoneUp:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.5 9 3c.6-.1 1.2.2 1.4.8l1.2 3c.2.5 0 1.1-.4 1.5l-1.5 1.2a14.6 14.6 0 0 0 5.8 5.8l1.2-1.5c.4-.4 1-.6 1.5-.4l3 1.2c.6.2.9.8.8 1.4l-.5 2.4c-.1.7-.8 1.2-1.5 1.2C10.6 19.6 4.4 13.4 4.4 5c0-.7.5-1.4 1.2-1.5Z"/></svg>',callEnd:'<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(135 12 12)"><path d="M6.6 3.5 9 3c.6-.1 1.2.2 1.4.8l1.2 3c.2.5 0 1.1-.4 1.5l-1.5 1.2a14.6 14.6 0 0 0 5.8 5.8l1.2-1.5c.4-.4 1-.6 1.5-.4l3 1.2c.6.2.9.8.8 1.4l-.5 2.4c-.1.7-.8 1.2-1.5 1.2C10.6 19.6 4.4 13.4 4.4 5c0-.7.5-1.4 1.2-1.5Z"/></g></svg>',phoneDown:'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.5 9 3c.6-.1 1.2.2 1.4.8l1.2 3c.2.5 0 1.1-.4 1.5l-1.5 1.2a14.6 14.6 0 0 0 5.8 5.8l1.2-1.5c.4-.4 1-.6 1.5-.4l3 1.2c.6.2.9.8.8 1.4l-.5 2.4c-.1.7-.8 1.2-1.5 1.2C10.6 19.6 4.4 13.4 4.4 5c0-.7.5-1.4 1.2-1.5Z"/></svg>'};
 const q=s=>panel.querySelector(s);
 const setIc=(btn,ic,lbl,pressed)=>{try{const s=btn?.querySelector('.call-ic');if(s)s.innerHTML=ICONS[ic]||'';const l=btn?.querySelector('.call-lbl');if(l)l.textContent=lbl;if(btn)btn.setAttribute('aria-pressed',String(!!pressed));if(btn)btn.classList.toggle('is-on',!!pressed&&pressed!==null);}catch{}};
 const mute=q('[data-action="toggle-call-mute"]'),end=q('[data-action="end-call"]'),spk=q('[data-action="toggle-call-speaker"]'),vid=q('[data-action="toggle-call-video"]'),acc=q('[data-action="accept-call"]'),dec=q('[data-action="decline-call"]'),swc=q('[data-action="switch-call-camera"]'),swp=null; // v79: swap moved to More sheet; main row = Mute/Speaker/Video/Switch/End only
 const isIncoming=state.callState==='incoming';
 if(acc){acc.hidden=!isIncoming;setIc(acc,'phoneUp','Accept',null);acc.setAttribute('aria-label','Accept call');}
 if(dec){dec.hidden=!isIncoming;setIc(dec,'callEnd','Decline',null);dec.setAttribute('aria-label','Decline call');}
 const inCall=['connecting','connected'].includes(state.callState); try{ const _ex=document.getElementById('call-extra-actions'); if(_ex) _ex.hidden=true; const _bb=document.getElementById('call-blur-bar'); if(_bb) _bb.hidden=true; const _fab=document.getElementById('call-more-open-btn'); if(_fab) _fab.hidden=!(callIsActive()&&state.callState!=='incoming'); const _sh=document.getElementById('call-more-sheet'); if(_sh&&state.callState==='incoming') _sh.hidden=true; const _grp=document.getElementById('call-group-grid'); if(_grp && state.callPeers.size>0) ensureGroupGrid(); if(state.callState==='connected' && loadCallSettings().captions && !captionOn){ /* auto captions if enabled */ try{ if(!captionRec) toggleCaptions(); }catch(e){} } }catch(e){}
 const showControls=callIsActive()&&!isIncoming;
 if(mute){mute.hidden=!showControls;setIc(mute,state.callMuted?'micOff':'mic',state.callMuted?'Unmute':'Mute',state.callMuted);mute.setAttribute('aria-label',state.callMuted?'Unmute microphone':'Mute microphone');}
 if(spk){spk.hidden=!showControls;const on=state.callSpeaker!==false;setIc(spk,'speaker',on?'Speaker':'Earpiece',on);spk.setAttribute('aria-label',on?'Speaker on':'Speaker off');}
 if(vid){vid.hidden=!showControls;setIc(vid,'video',state.callVideoOn?'Video off':'Video',state.callVideoOn);vid.setAttribute('aria-label',state.callVideoOn?'Turn video off':'Turn video on');} const _showVideoTools=showControls; if(swc){swc.hidden=!_showVideoTools;setIc(swc,'switch',state.callCamFacing==='environment'?'Front':'Rear',state.callCamFacing==='environment');swc.setAttribute('aria-label','Switch camera');} if(swp){swp.hidden=!_showVideoTools;setIc(swp,'swap','Swap',state.callVideoSwapped);swp.setAttribute('aria-label','Swap video view');} try{updateCallZoomUI();}catch{}
 if(end){end.hidden=!callIsActive()||isIncoming;const txt='End call';setIc(end,'callEnd',txt,null);end.setAttribute('aria-label',txt);}
 panel.classList.toggle('is-incoming',isIncoming);
 panel.classList.toggle('is-connected',state.callState==='connected');
 panel.classList.toggle('is-ringing',state.callState==='outgoing');
 panel.classList.toggle('is-video',!!state.callVideoOn); try{updateCallVideoLayout();}catch{}
 try{const lv=$('#voice-call-local-video');if(lv&&!state.callVideoOn)lv.hidden=true;const rv=$('#voice-call-remote-video');if(rv&&!state.callRemoteStream?.getVideoTracks?.().length)rv.hidden=true;}catch{}
 try{const f=isIncoming&&acc?acc:(end&&!end.hidden?end:acc);if(f&&f.offsetParent!==null)f.focus({preventScroll:true});}catch{}
}
try{flattenCallVideoFrame();}catch{}
function hideCallPanel(){const panel=$('#voice-call-panel');if(!panel)return; try{closeCallMore();}catch(e){} if(panel.hidden){try{document.body.classList.remove('call-active');}catch{}return;} panel.classList.add('is-hiding'); clearTimeout(panel.__hideTimer); panel.__hideTimer=setTimeout(()=>{panel.hidden=true;panel.classList.remove('is-hiding');try{document.body.classList.remove('call-active');}catch{}},180);}
function hideIncomingCallDialog(){const d=$('#voice-call-incoming');if(d?.open)d.close();}
function ensureCallAudioCtx(){try{if(!state.callRingCtx||state.callRingCtx.state==='closed'){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;state.callRingCtx=new AC();}if(state.callRingCtx.state==='suspended')state.callRingCtx.resume().catch(()=>{});return state.callRingCtx;}catch{return null;}}
function playCallRingBurst(mode){const ctx=ensureCallAudioCtx();if(!ctx)return;try{const t0=ctx.currentTime+0.02;const master=ctx.createGain();master.gain.value=1;master.connect(ctx.destination);if(mode==='incoming'){[0,0.3].forEach(off=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=1180;g.gain.setValueAtTime(0.0001,t0+off);g.gain.exponentialRampToValueAtTime(0.32,t0+off+0.03);g.gain.exponentialRampToValueAtTime(0.0001,t0+off+0.24);o.connect(g);g.connect(master);o.start(t0+off);o.stop(t0+off+0.26);(state.callRingOsc=state.callRingOsc||[]).push(o);});}else{const o1=ctx.createOscillator(),o2=ctx.createOscillator();o1.type='sine';o2.type='sine';o1.frequency.value=440;o2.frequency.value=480;const g=ctx.createGain();g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(0.2,t0+0.06);g.gain.exponentialRampToValueAtTime(0.0001,t0+0.5);o1.connect(g);o2.connect(g);g.connect(master);o1.start(t0);o2.start(t0);o1.stop(t0+0.55);o2.stop(t0+0.55);state.callRingOsc=[o1,o2];}state.callRingMaster=master;}catch{}}
function startCallRing(mode){try{const _ac=ensureCallAudioCtx();_ac?.resume?.()?.catch?.(()=>{});}catch{} try{window.EthiogramVoice?.enterCallAudio?.();}catch{} if(!['outgoing','incoming'].includes(mode))return;if(state.callState!=='outgoing'&&state.callState!=='incoming'&&state.callState!=='connecting')return;if(state.callRingMode===mode&&state.callRingTimer)return;stopCallRing();state.callRingMode=mode;playCallRingBurst(mode);const gap=mode==='incoming'?1400:2600;state.callRingTimer=setInterval(()=>{if(state.callState!=='outgoing'&&state.callState!=='incoming'&&state.callState!=='connecting'){stopCallRing();return;}playCallRingBurst(state.callRingMode);},gap);}
function stopCallRing(){try{if(state.callRingTimer){clearInterval(state.callRingTimer);state.callRingTimer=null;}}catch{}try{(state.callRingOsc||[]).forEach(o=>{try{o.stop();}catch{}});}catch{}try{state.callRingMaster?.disconnect?.();}catch{}state.callRingOsc=null;state.callRingMaster=null;state.callRingMode=null;}
async function requestCallProximity(){
  if(!state.__wlVisBound){try{state.__wlVisBound=true;document.addEventListener('visibilitychange',()=>{try{if(document.visibilityState==='visible'&&callIsActive()&&navigator.wakeLock&&navigator.wakeLock.request){navigator.wakeLock.request('screen').then(w=>{state.callWakeLock=w;}).catch(()=>{});}}catch{}});}catch{}}
  try{if(window.EthiogramVoice&&typeof window.EthiogramVoice.setCallProximity==='function'){window.EthiogramVoice.setCallProximity(true,state.callSpeaker!==false,!!state.callVideoOn);state.callProxNative=true;try{const chip=$('#voice-call-prox');if(chip)chip.hidden=true;}catch{}return;}}catch{state.callProxNative=false;}try{if(navigator.wakeLock&&navigator.wakeLock.request){const wl=await navigator.wakeLock.request('screen');state.callWakeLock=wl;try{wl.addEventListener('release',()=>{state.callWakeLock=null;});}catch{}}}catch{}try{const chip=$('#voice-call-prox');if(chip)chip.hidden=false;}catch{}}
function releaseCallProximity(){try{if(window.EthiogramVoice&&typeof window.EthiogramVoice.setCallProximity==='function')window.EthiogramVoice.setCallProximity(false,false,false);}catch{}try{state.callWakeLock?.release?.();}catch{}state.callWakeLock=null;state.callProxNative=false;try{const chip=$('#voice-call-prox');if(chip)chip.hidden=true;}catch{}}
async function requestCallCamera(){
 try{window.EthiogramVoice?.requestCameraPermission?.();}catch{}
 // v55: wait up to ~5s for the native Android camera dialog to be answered, so the
 // WebView permission request does not fire while the dialog is still open (that race
 // left WebView denying the camera -> "No camera was found").
 try{if(window.EthiogramVoice&&window.EthiogramVoice.isCameraPermissionGranted){for(let _pc=0;_pc<10;_pc++){if(window.EthiogramVoice.isCameraPermissionGranted()==='granted'){await new Promise(_r=>setTimeout(_r,300));return true;}await new Promise(_r=>setTimeout(_r,500));}}}catch{}
 return false;
}
let __callCamInflight=null; // v55: single-flight — call-start + Video tap + Rear toggle must share ONE acquisition
async function stopAllCallVideoTracks(waitMs){
  // v58: exhaustive, synchronous stop of EVERY video track we ever hold.
  // Zombie-camera cause: endVoiceCall early-returns skipped stopCallMedia, and
  // background/pagehide never released. This now covers:
  //  - state.callLocalStream video tracks
  //  - state.callVideoTrack / callVideoRawTrack / callZoomCanvasTrack
  //  - state.callAudioEnhancedTrack (canvas pipeline shares it)
  //  - the hidden zoom <video> element's srcObject stream
  const seen=new Set();
  const add=t=>{try{if(t&&t.readyState!=='ended'&&!seen.has(t)){seen.add(t);}}catch{}};
  try{state.callLocalStream?.getVideoTracks?.().forEach(add);}catch{}
  try{add(state.callVideoTrack);}catch{}
  try{add(state.callVideoRawTrack);}catch{}
  try{add(state.callZoomCanvasTrack);}catch{}
  try{add(state.callAudioEnhancedTrack);}catch{}
  try{const zv=state.callZoomVidEl;const zs=zv&&zv.srcObject;zs&&zs.getTracks&&zs.getTracks().forEach(add);}catch{}
  seen.forEach(t=>{try{t.stop();}catch(e){try{console.warn('[v58 cam release]',e&&e.name,e&&e.message);}catch{}}});
  try{stopCallZoomPipeline();}catch{}
  try{const lv=$('#voice-call-local-video');if(lv){try{lv.pause&&lv.pause();}catch{}lv.srcObject=null;lv.hidden=true;}}catch{}
  try{const rv=$('#voice-call-remote-video');if(rv){try{rv.pause&&rv.pause();}catch{}}}catch{}
  try{state.callVideoTrack=null;state.callVideoRawTrack=null;state.callZoomCanvasTrack=null;state.callVideoOn=false;state.callVideoSender=null;}catch{}
  if(waitMs)await new Promise(r=>setTimeout(r,waitMs));
}
// v58: single entry point for releasing the camera — used by End/Cancel/hangup,
// visibilitychange/pagehide/beforeunload, native onPause, and the safety watchdog.
async function releaseAllCallTracks(reason){
  try{console.warn('[v58 releaseAllCallTracks]',reason||'');}catch{}
  try{clearTimeout(window.__cameraSafetyTimer);window.__cameraSafetyTimer=null;}catch{}
  try{await stopAllCallVideoTracks(0);}catch{}
  // Give Samsung HAL time to drop the camera before we tell WebChrome it's free.
  // Two-step wait: most devices release in <800ms; final 1500ms covers HAL lag.
  try{await new Promise(r=>setTimeout(r,900));}catch{}
  try{await stopAllCallVideoTracks(350);}catch{}
  try{window.__ethiogramLastCameraRelease=Date.now();}catch{}
}
window.__ethiogramStopCamera = function(reason){
  try{releaseAllCallTracks(reason||'bg');}catch{}
};
window.__ethiogramStopCameraSync = function(){
  // synchronous best-effort stop for pagehide/beforeunload where async may not finish
  try{
    const seen=new Set();
    const add=t=>{try{if(t&&!seen.has(t))seen.add(t);}catch{}};
    try{state.callLocalStream&&state.callLocalStream.getVideoTracks().forEach(add);}catch{}
    try{add(state.callVideoTrack);}catch{}
    try{add(state.callVideoRawTrack);}catch{}
    try{add(state.callZoomCanvasTrack);}catch{}
    try{add(state.callAudioEnhancedTrack);}catch{}
    try{const zv=state.callZoomVidEl;const zs=zv&&zv.srcObject;zs&&zs.getTracks&&zs.getTracks().forEach(add);}catch{}
    seen.forEach(t=>{try{t.stop();}catch{}});
    try{stopCallZoomPipeline();}catch{}
    try{const lv=$('#voice-call-local-video');if(lv){try{lv.pause&&lv.pause();}catch{}lv.srcObject=null;}}catch{}
  }catch{}
};
async function getCallCamera(facing, opts){
  if(__callCamInflight)return __callCamInflight;
  const o=opts||{};
  __callCamInflight=(async()=>{
  const face=facing||state.callCamFacing||'user';
  const requireFacing=!!o.requireFacing;
  const deviceIdHint=o.deviceIdHint||(state.callCamDeviceIds&&state.callCamDeviceIds[face])||null;
  if(!navigator.mediaDevices?.getUserMedia)throw Error('This browser cannot open the camera. Try a current browser such as Chrome.');
  await stopAllCallVideoTracks(0);
  // Enumerate devices BEFORE opening so we can try exact deviceIds (most reliable on Samsung/Galaxy)
  let enumDevices=[];
  try{
    const devs=await navigator.mediaDevices.enumerateDevices();
    enumDevices=devs.filter(d=>d.kind==='videoinput'&&d.deviceId);
  }catch{enumDevices=[];}
  // Order: deviceIdHint first, then label-matching devices, then others
  const orderedIds=[];
  const pushId=id=>{if(id&&!orderedIds.includes(id))orderedIds.push(id);};
  pushId(deviceIdHint);
  enumDevices.filter(d=>deviceLabelMatchesFacing(d.label,face)).forEach(d=>pushId(d.deviceId));
  enumDevices.forEach(d=>pushId(d.deviceId));
  const attempts=[];
  orderedIds.forEach(id=>attempts.push({video:{deviceId:{exact:id}},audio:false,_did:id}));
  attempts.push({video:{facingMode:{exact:face}},audio:false});
  attempts.push({video:{facingMode:{ideal:face}},audio:false});
  attempts.push({video:{facingMode:{ideal:face},width:{ideal:1280},height:{ideal:720}},audio:false});
  if(deviceIdHint)attempts.push({video:{deviceId:{ideal:deviceIdHint}},audio:false});
  attempts.push({video:true,audio:false});
  let lastErr=null;
  for(let i=0;i<attempts.length;i++){
    const att=attempts[i];
    try{
      const st=await navigator.mediaDevices.getUserMedia(att);
      const tr=st&&st.getVideoTracks&&st.getVideoTracks()[0];
      if(!tr||tr.readyState==='ended'){ try{st&&st.getTracks().forEach(x=>x.stop());}catch{} continue; }
      const match=trackMatchesFacing(tr, face);
      // If we require a specific facing and the track positively reports the OTHER facing, reject it
      if(requireFacing&&match===false){
        console.warn('[v60 switch] rejecting wrong-facing track', trackFacingInfo(tr), 'wanted', face);
        try{st.getTracks().forEach(x=>x.stop());}catch{}
        lastErr=new Error('Wrong camera (wanted '+face+')');
        await new Promise(r=>setTimeout(r,500));
        continue;
      }
      // If facing is unknown but this was a deviceId/facing attempt, accept; verification only rejects positive mismatch
      try{cacheCallCameraIds(st);}catch{}
      // Remember the exact facing actually obtained for callers
      try{
        const info=trackFacingInfo(tr);
        if(info.facingMode)state.callCamDeviceIds[info.facingMode]=info.deviceId||state.callCamDeviceIds[info.facingMode];
      }catch{}
      return st;
    }catch(e){
      lastErr=e;
      console.warn('[v60 camera attempt]', i, e&&e.name, e&&e.message);
      if(e&&['NotAllowedError','PermissionDeniedError','SecurityError'].includes(e.name))break;
      await new Promise(r=>setTimeout(r,450));
    }
  }
  const e=lastErr||new Error('Unknown');
  if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(e?.name))throw Object.assign(Error('Camera permission needed ('+e.name+'). Allow Camera for Ethiogram in Android Settings > Apps > Ethiogram > Permissions, then tap Video again.'),{code:'camera_denied',cause:e});
  if(requireFacing)throw Error('Could not switch to '+(face==='environment'?'rear':'front')+' camera ('+(e?.name||'Error')+'). Tap Front/Rear again to retry.');
  throw Error('Camera open failed ('+(e?.name||'Error')+'). Tap Video again to retry.');
  })();
  try{return await __callCamInflight;}finally{__callCamInflight=null;}
}
function cacheCallCameraIds(stream){
  try{
    const t=stream&&stream.getVideoTracks&&stream.getVideoTracks()[0]; if(!t)return;
    let s={}; try{s=t.getSettings?t.getSettings():{};}catch{}
    const lbl=(s.label||t.label||'').toLowerCase();
    state.callCamDeviceIds=state.callCamDeviceIds||{};
    const did=s.deviceId||null;
    if(s.facingMode&&did)state.callCamDeviceIds[s.facingMode]=did;
    if(lbl.includes('back')||lbl.includes('rear')||lbl.includes('environment')){if(did)state.callCamDeviceIds.environment=did;}
    else if(lbl.includes('front')||lbl.includes('selfie')||lbl.includes('user')){if(did)state.callCamDeviceIds.user=did;}
    // Also remember deviceId->facing for enumeration fallback
    if(did&&s.facingMode)state.callCamDeviceIds['did_'+did]=s.facingMode;
  }catch{}
}
function trackFacingInfo(track){
  let s={}; try{s=track&&track.getSettings?track.getSettings():{};}catch{}
  const lbl=(s.label||(track&&track.label)||'').toLowerCase();
  return {facingMode:s.facingMode||'', label:lbl, deviceId:s.deviceId||''};
}
function trackMatchesFacing(track, face){
  try{
    const info=trackFacingInfo(track);
    if(info.facingMode){ return info.facingMode===face; }
    if(info.label){
      if(face==='user'&&(info.label.includes('back')||info.label.includes('rear')||info.label.includes('environment')))return false;
      if(face==='environment'&&(info.label.includes('front')||info.label.includes('selfie')))return false;
      if(face==='user'&&(info.label.includes('front')||info.label.includes('selfie')))return true;
      if(face==='environment'&&(info.label.includes('back')||info.label.includes('rear')))return true;
    }
    return null; // unknown
  }catch{return null;}
}
function deviceLabelMatchesFacing(label, face){
  const l=(label||'').toLowerCase();
  if(face==='user')return l.includes('front')||l.includes('selfie')||l.includes('user');
  if(face==='environment')return l.includes('back')||l.includes('rear')||l.includes('environment');
  return false;
}
function updateCallVideoLayout(){
  try{
    const panel=$('#voice-call-panel');if(!panel)return;
    const localOn=!!state.callVideoOn;
    let remoteOn=false;
    try{remoteOn=!!state.callRemoteStream?.getVideoTracks?.().some(t=>t&&t.readyState==='live'&&t.muted===false);}catch{remoteOn=!!state.callRemoteStream?.getVideoTracks?.().length;}
    state.callRemoteVideoOn=remoteOn;
    const anyVideo=localOn||remoteOn;
    panel.classList.toggle('is-video',anyVideo);
    panel.classList.toggle('is-audio',!anyVideo);
    panel.classList.remove('is-remote-big','is-local-big','is-local-small','is-remote-small');
    if(localOn&&remoteOn){
      panel.classList.add(state.callVideoSwapped?'is-local-big':'is-remote-big');
    }else if(localOn&&!remoteOn){
      panel.classList.add(state.callVideoSwapped?'is-local-small':'is-local-big');
    }else if(remoteOn&&!localOn){
      panel.classList.add(state.callVideoSwapped?'is-remote-small':'is-remote-big');
    }
    try{
      const lv=$('#voice-call-local-video');if(lv){lv.hidden=!localOn;}
      const rv=$('#voice-call-remote-video');if(rv){rv.hidden=!remoteOn;}
    }catch{}
    try{
      const q=$('#voice-call-quality');
      if(q){const showQ=state.callState==='connected'&&(localOn||remoteOn);q.hidden=!showQ;if(showQ)updateCallQualityBadge(); else try{updateCallQualityBadge();}catch{}}
    }catch{} try{updateCallZoomUI();}catch{}
  }catch{}
}
try{flattenCallVideoFrame();}catch{}
async function renegotiateCall(){
  try{if(state.callRenegBusy)return;if(state.callPc&&['stable','have-local-offer'].includes(state.callPc.signalingState)&&state.callPc.signalingState!=='stable')return;}catch(e){}

  if(!state.callPc||!callIsActive())return;
  if(!['connected','connecting'].includes(state.callState))return;
  if(state.callRenegBusy)return;
  const now=Date.now();
  if(state.__renegAt&&now-state.__renegAt<800){
    try{clearTimeout(state.callRenegTimer);}catch{}
    try{state.callRenegTimer=setTimeout(()=>{state.__renegAt=0;renegotiateCall().catch(()=>{});},850);}catch{}
    return;
  }
  let stable=false;
  try{stable=state.callPc.signalingState==='stable';}catch{stable=false;}
  if(!stable){
    try{const _ss=state.callPc.signalingState; if(_ss==='have-local-offer'&&state.callRole==='caller'&&!state.callPc.remoteDescription){state.__renegStuck=0; try{console.log('[v69 call] v69-resend-offer via reneg');}catch(e){} await resendLocalOfferIfNeeded(); return;} if(_ss==='have-remote-offer'&&state.callRole==='callee'){state.__renegStuck=0; try{const _a=await state.callPc.createAnswer(); await state.callPc.setLocalDescription(_a); await sendVoiceCallSignal(state.callPeerId,'answer',state.callId,{sdp:state.callPc.localDescription?.toJSON?.()||state.callPc.localDescription});}catch(e){} return;}}catch(e){}
    state.__renegStuck=(state.__renegStuck||0)+1;
    if(state.__renegStuck>10){try{console.warn('Renegotiation gave up: signaling stuck');}catch{} state.__renegStuck=0; return;}
    try{clearTimeout(state.callRenegTimer);}catch{}
    try{state.callRenegTimer=setTimeout(()=>{state.__renegAt=0;renegotiateCall().catch(()=>{});},1200);}catch{}
    return;
  }
  try{
    state.callRenegBusy=true;
    state.__renegAt=Date.now();
    const off=await state.callPc.createOffer();
    await state.callPc.setLocalDescription(off);
    await sendVoiceCallSignal(state.callPeerId,'reneg-offer',state.callId,{sdp:state.callPc.localDescription?.toJSON?.()||state.callPc.localDescription});
    state.__renegStuck=0;
  }catch(e){try{console.warn('Video renegotiation failed:',e?.message||e);}catch{}}
  finally{state.callRenegBusy=false;}
}
async function pollCallQuality(){
  if(!state.callPc||state.callState!=='connected')return;
  try{
    if(typeof state.callPc.getStats!=='function')return;
    const stats=await state.callPc.getStats();
    if(!stats)return;
    let rtt=null,fps=null;
    const handleStat=(s)=>{
      if(!s)return;
      if(s.type==='candidate-pair'&&(s.state==='succeeded'||s.state==='completed')&&typeof s.currentRoundTripTime==='number'){rtt=s.currentRoundTripTime;}
      if(s.type==='inbound-rtp'&&s.kind==='video'&&typeof s.framesPerSecond==='number'){fps=s.framesPerSecond;}
    };
    try{
      if(typeof stats.forEach==='function')stats.forEach(s=>handleStat(s));
      else if(typeof stats.values==='function'){for(const s of stats.values())handleStat(s);}
      else if(typeof stats.entries==='function'){for(const pair of stats.entries()){try{handleStat(pair[1]);}catch{}}}
    }catch{}
    const q=$('#voice-call-quality');if(!q)return;
    q.classList.remove('is-good','is-fair','is-poor');
    if(rtt===null&&fps===null){q.textContent='\u25ef\u25ef\u25ef Connecting';q.classList.add('is-fair');q.hidden=false;return;}
    if((rtt===null||rtt<0.18)&&(fps===null||fps>=15)){q.textContent='\u25cf\u25cf\u25cf Good';q.classList.add('is-good');}
    else if((rtt===null||rtt<0.38)&&(fps===null||fps>=8)){q.textContent='\u25cf\u25cf\u25ef Fair';q.classList.add('is-fair');}
    else{q.textContent='\u25cf\u25ef\u25ef Weak';q.classList.add('is-poor');}
    q.hidden=false;
  }catch{}
}
async function switchCallCamera(){
  if(!callIsActive()||state.callState==='incoming')return;
  if(state.__videoBusy||state.__switching)return;
  state.__videoBusy=true; state.__switching=true;
  const labelIdx=()=>{
    const st=state.callState;
    if(st==='connected')return 'Connected';
    if(st==='outgoing')return 'Calling\u2026';
    return 'Connecting\u2026';
  };
  const prevFacing=state.callCamFacing;
  const targetFacing=prevFacing==='user'?'environment':'user';
  const oldTrack=state.callVideoTrack;
  const oldRaw=state.callVideoRawTrack;
  try{
    if(!state.callVideoOn||!oldTrack||oldTrack.readyState!=='live'){
      state.callCamFacing=targetFacing;
      showCallPanel(labelIdx(),targetFacing==='environment'?'Rear camera set. Tap Video to open.':'Front camera set. Tap Video to open.');
      updateCallVideoLayout();
      return;
    }
    state.callCamFacing=targetFacing;
    showCallPanel(labelIdx(),'Switching camera\u2026');
    try{const swc=$('#voice-call-switch');if(swc)swc.setAttribute('aria-disabled','true');}catch{}
    try{stopCallZoomPipeline();}catch{}
    // Exhaustive stop of old camera (raw, effective, canvas, preview) then HAL wait
    try{if(oldRaw&&oldRaw!==oldTrack)oldRaw.stop();}catch{}
    try{if(oldTrack)oldTrack.stop();}catch{}
    try{state.callVideoTrack=null;state.callVideoRawTrack=null;state.callZoomCanvasTrack=null;}catch{}
    try{const lv=$('#voice-call-local-video');if(lv){try{lv.pause&&lv.pause();}catch{}/* keep last frame during switch: no black flash */}}catch{}
    try{const _p0=$('#voice-call-panel');if(_p0)_p0.classList.add('is-switching');}catch{}
    updateCallVideoLayout();
    await new Promise(r=>setTimeout(r,1000));
    const deviceIdHint=(state.callCamDeviceIds&&state.callCamDeviceIds[targetFacing])||null;
    const stream=await getCallCamera(targetFacing,{deviceIdHint:deviceIdHint,requireFacing:true});
    const nt=stream.getVideoTracks()[0];
    if(!nt||nt.readyState==='ended')throw Error('No camera available.');
    // Final verify: if track positively reports wrong facing, fail rather than show wrong camera
    const vm=trackMatchesFacing(nt,targetFacing);
    if(vm===false){
      try{nt.stop();}catch{}
      throw Error('Wrong camera opened. Tap Front/Rear again to retry.');
    }
    state.callVideoRawTrack=nt;
    // Reset pinch zoom to 1.0x for the new camera (per-camera zoom, no carry of old crop)
    try{state.callZoomCur=1;state.callZoomEffective=1;if(targetFacing==='environment')state.callZoomEnv=1;else state.callZoomUser=1;state.pinchDist=0;}catch{}
    try{refreshCallZoomCaps();}catch{}
    try{await probeCallZoomSupport(nt);}catch{}
    let effTrack=nt;
    try{const piped=await ensureCallZoomPipeline(nt);if(piped)effTrack=piped;}catch(e){try{console.warn("Zoom pipeline switch failed:",e&&e.message?e.message:e);}catch{}}
    state.callVideoTrack=effTrack;
    state.callVideoOn=true;
    try{await applyCallZoom(1);}catch(e){try{console.warn("Zoom reset apply failed:",e&&e.message?e.message:e);}catch{}}
    if(state.callPc&&state.callVideoSender){
      try{await state.callVideoSender.replaceTrack(state.callVideoTrack);}catch(e){try{state.callPc.removeTrack(state.callVideoSender);}catch{}try{state.callVideoSender=state.callPc.addTrack(state.callVideoTrack,new MediaStream([state.callVideoTrack]));}catch{}try{await renegotiateCall();}catch{}}
    }else if(state.callPc){
      try{state.callVideoSender=state.callPc.addTrack(state.callVideoTrack,new MediaStream([state.callVideoTrack]));await renegotiateCall();}catch(e){try{console.warn('Switch addTrack failed:',e?.message||e);}catch{}}
    }
    try{const lv=$('#voice-call-local-video');if(lv){lv.srcObject=new MediaStream([state.callVideoTrack]);lv.hidden=false;lv.muted=true;lv.playsInline=true;try{lv.setAttribute('playsinline','');}catch{}lv.play?.().catch(()=>{});}}catch{}
    try{nt.addEventListener?.('ended',()=>{if(state.callVideoTrack===nt){state.callVideoOn=false;showCallPanel(labelIdx(),'Camera stopped. Tap Video to reopen.');}});}catch{}
    try{flattenCallVideoFrame();}catch{}
    try{const _p1=$('#voice-call-panel');if(_p1)_p1.classList.remove('is-switching');}catch{}
    showCallPanel(labelIdx(),targetFacing==='environment'?'Rear camera on.':'Front camera on.');
    updateCallVideoLayout();
  }catch(e){
    // Revert facing so button/label matches what is actually open, and mark video off for clean retry
    try{state.callCamFacing=prevFacing;}catch{}
    try{if(!state.callVideoTrack||state.callVideoTrack.readyState!=='live'){state.callVideoOn=false;state.callVideoTrack=null;state.callVideoRawTrack=null;}}catch{}
    try{const _m=e?.message||'Could not switch camera.';$('#voice-call-detail').textContent=state.callVideoOn?_m:_m+' Tap Video to reopen.';}catch{}
    try{console.warn('Camera switch failed:',e?.name||'',e?.message||e);}catch{}
    updateCallVideoLayout();
  }finally{
    state.__videoBusy=false; state.__switching=false;
    try{const _p2=$('#voice-call-panel');if(_p2)_p2.classList.remove('is-switching');}catch{}
    try{const swc=$('#voice-call-switch');if(swc)swc.removeAttribute('aria-disabled');}catch{}
  }
}
function swapCallView(){
  {const _n=Date.now();if(state.__swapAt&&_n-state.__swapAt<250)return;state.__swapAt=_n;}
  // Always toggle preference so preview, single-video, and both-video layouts all respond visibly
  state.callVideoSwapped=!state.callVideoSwapped;
  try{
    const st=state.callState;
    const lbl=st==='connected'?'Connected':st==='outgoing'?'Calling\u2026':'Connecting\u2026';
    const hasVideo=!!(state.callVideoOn||state.callRemoteVideoOn);
    let detail='';
    if(!hasVideo)detail='Video off — swap will apply when video is on.';
    else if(localIsLargeLayout(detail='')){}
    if(hasVideo){
      // Human-readable hint for both-video case; single-video preview uses same toggle message
      detail=state.callVideoSwapped?'You are large. Tap again to swap back.':'You are small. Tap again to swap.';
    }
    showCallPanel(lbl,detail);
    updateCallVideoLayout();
  }catch{try{updateCallVideoLayout();}catch{}}
}
function localIsLargeLayout(){return !!state.callVideoSwapped;}

function getCallCameraZoomCaps(track){
  try{
    if(!track)return null;
    let caps=null;
    try{
      const c=track.getCapabilities&&track.getCapabilities();
      if(c&&c.zoom)caps=c.zoom;
    }catch(e){}
    if(!caps){
      try{
        const s=track.getSettings&&track.getSettings();
        if(s&&typeof s.zoom==='number')caps={min:1,max:Math.max(2,s.zoom),step:0.5};
      }catch(e){}
    }
    if(!caps||typeof caps.max!=='number'){
      // Samsung WebView fallback defaults; peer still sees whatever applyConstraints accepts
      caps={min:1,max:4,step:0.5};
    }
    const min=typeof caps.min==='number'?caps.min:1;
    const max=typeof caps.max==='number'&&caps.max>min?caps.max:4;
    const step=typeof caps.step==='number'&&caps.step>0?caps.step:0.5;
    return {min,max,step};
  }catch{return {min:1,max:4,step:0.5};}
}
function refreshCallZoomCaps(){
  try{
    const tr=state.callVideoTrack;
    if(!tr||tr.readyState!=='live')return;
    const caps=getCallCameraZoomCaps(tr);
    state.callZoomCaps=caps;
    state.callZoomMin=caps.min;
    state.callZoomMax=caps.max;
    state.callZoomStep=caps.step;
    const want=state.callCamFacing==='environment'?state.callZoomEnv:state.callZoomUser;
    const clamped=Math.min(caps.max,Math.max(caps.min,want||1));
    state.callZoomCur=clamped;
    // keep per-camera store clamped
    if(state.callCamFacing==='environment')state.callZoomEnv=clamped; else state.callZoomUser=clamped;
    updateCallZoomUI();
  }catch{}
}
function updateCallZoomUI(){
  try{try{bindCallZoomPinch();}catch{}
    const wrap=$('#voice-call-zoom'),val=$('#voice-call-zoom-val');
    const hasRaw=!!(state.callVideoRawTrack&&state.callVideoRawTrack.readyState==='live');
    const hasEff=!!(state.callVideoTrack&&state.callVideoTrack.readyState==='live');
    const show=!!(state.callVideoOn&&hasEff&&callIsActive()&&state.callState!=='incoming');
    if(wrap)wrap.hidden=!show;
    if(val&&show){val.textContent=(state.callZoomEffective||state.callZoomCur||1).toFixed(1)+'×'; val.setAttribute('title','Pinch on video to zoom');}
  }catch{}
}
// ---- v52: real canvas zoom (peer sees it), auto picture quality, audio enhancer ----
function getCallCanvasSizeForTier(tier,srcW,srcH){
  // v54: preserve source aspect — forcing 1280x720 on a portrait front camera stretched the picture.
  let box={w:1280,h:720,bitrate:2500000,fps:30};
  try{
    if(tier==='360p')box={w:640,h:360,bitrate:600000,fps:22};
    else if(tier==='540p')box={w:960,h:540,bitrate:1200000,fps:28};
  }catch{}
  try{
    const sw=Number(srcW)||0, sh=Number(srcH)||0;
    if(sw>10&&sh>10){
      const scale=Math.min(box.w/sw, box.h/sh);
      const w=Math.max(160,Math.round((sw*scale)/2)*2);
      const h=Math.max(120,Math.round((sh*scale)/2)*2);
      return {w,h,bitrate:box.bitrate,fps:box.fps};
    }
  }catch{}
  return box;
}
function getCallZoomCanvasSize(){ try{ const v=state.callZoomVidEl; return getCallCanvasSizeForTier(state.callQualityTier||'720p', v&&v.videoWidth, v&&v.videoHeight); }catch{ return getCallCanvasSizeForTier(state.callQualityTier||'720p'); } }
function drawCallZoomFrame(){
  try{
    const vid=state.callZoomVidEl, cv=state.callZoomCanvas;
    if(!vid||!cv)return;
    if(vid.readyState<2||!vid.videoWidth||!vid.videoHeight)return;
    const ctx=cv.getContext('2d');
    if(!ctx)return;
    try{ if(state.callVideoRawTrack&&state.callVideoRawTrack.readyState==='ended'&&state.callZoomCanvasTrack&&state.callZoomCanvasTrack.readyState!=='ended'){ try{state.callZoomCanvasTrack.stop();}catch{} } }catch{}
    const z=Math.max(1, Math.min(4, state.callZoomEffective||state.callZoomCur||1));
    const vw=vid.videoWidth, vh=vid.videoHeight;
    let sw=vw/z, sh=vh/z;
    // keep aspect within source; center crop
    let sx=(vw-sw)/2, sy=(vh-sh)/2;
    if(sx<0){sx=0;sw=vw;} if(sy<0){sy=0;sh=vh;}
    ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  }catch(e){try{console.warn('drawCallZoomFrame failed',e&&e.message?e.message:e);}catch{}}
}
function stopCallZoomPipeline(){
  try{ if(state.callZoomRAF){cancelAnimationFrame(state.callZoomRAF); state.callZoomRAF=0;} }catch{}
  try{
    const vid=state.callZoomVidEl;
    if(vid){ try{vid.srcObject=null;}catch{} try{vid.pause?.();}catch{} }
  }catch{}
  try{
    const tr=state.callZoomCanvasTrack;
    if(tr){ try{tr.stop();}catch{} }
  }catch{}
  state.callZoomVidEl=null; state.callZoomCanvas=null; state.callZoomCanvasTrack=null;
}
async function ensureCallZoomPipeline(rawTrack){
  try{
    if(!rawTrack||rawTrack.readyState!=='live')return null;
    // stop old pipeline (keep raw alive)
    try{ if(state.callZoomRAF){cancelAnimationFrame(state.callZoomRAF);} }catch{}
    try{ const oldV=state.callZoomVidEl; if(oldV){try{oldV.srcObject=null;}catch{}} }catch{}
    try{ const oldT=state.callZoomCanvasTrack; if(oldT){try{oldT.stop();}catch{}} }catch{}
    const vid=document.createElement('video');
    vid.muted=true; vid.playsInline=true; vid.autoplay=true;
    vid.style.cssText='position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0.01;pointer-events:none;';
    try{ document.body.appendChild(vid); }catch{}
    vid.srcObject=new MediaStream([rawTrack]);
    try{ await vid.play(); }catch{}
    // v54: wait for metadata/dimensions so canvas matches source aspect (portrait stays portrait)
    try{ for(let _w=0;_w<25&&(!vid.videoWidth||!vid.videoHeight);_w++){ await new Promise(r=>setTimeout(r,80)); } }catch{}
    const size=getCallCanvasSizeForTier(state.callQualityTier||'720p', vid.videoWidth, vid.videoHeight);
    const cv=document.createElement('canvas');
    cv.width=size.w; cv.height=size.h;
    // wait a frame for video dims
    try{ await new Promise(r=>setTimeout(r,120)); }catch{}
    drawCallZoomFrame();
    let canvasTrack=null;
    try{
      if(typeof cv.captureStream==='function'){
        const cs=cv.captureStream(size.fps);
        canvasTrack=cs.getVideoTracks()[0];
      }
    }catch(e){try{console.warn('captureStream failed',e&&e.message?e.message:e);}catch{}}
    if(!canvasTrack){ return null; }
    state.callZoomVidEl=vid; state.callZoomCanvas=cv; state.callZoomCanvasTrack=canvasTrack;
    state.callZoomEffective=state.callZoomCur||1;
    const loop=()=>{
      try{ drawCallZoomFrame(); }catch{}
      try{ state.callZoomRAF=requestAnimationFrame(loop); }catch{}
    };
    try{ state.callZoomRAF=requestAnimationFrame(loop); }catch{}
    return canvasTrack;
  }catch(e){try{console.warn('ensureCallZoomPipeline failed',e&&e.message?e.message:e);}catch{} return null;}
}
async function probeCallZoomSupport(track){
  // Return {nativeZoom:boolean, caps} — probe by applying zoom and reading getSettings
  try{
    if(!track||track.readyState!=='live')return {nativeZoom:false,caps:{min:1,max:4,step:0.5}};
    let caps=getCallCameraZoomCaps(track);
    // Try to verify native zoom actually changes settings
    try{
      const before=(track.getSettings?.()||{});
      await track.applyConstraints({zoom:2});
      // wait a tick
      await new Promise(r=>setTimeout(r,150));
      const after=(track.getSettings?.()||{});
      const bZ=typeof before.zoom==='number'?before.zoom:null;
      const aZ=typeof after.zoom==='number'?after.zoom:null;
      if(aZ!==null&&(aZ>1.4)){
        // native works
        try{ await track.applyConstraints({zoom:state.callZoomCur||1}); }catch{}
        return {nativeZoom:true,caps};
      }
      // reset to 1
      try{ await track.applyConstraints({zoom:1}); }catch{}
      return {nativeZoom:false,caps};
    }catch(e){
      return {nativeZoom:false,caps};
    }
  }catch{return {nativeZoom:false,caps:{min:1,max:4,step:0.5}};}
}
async function applyCallZoom(value){
  const raw=state.callVideoRawTrack||state.callVideoTrack;
  if(!raw||raw.readyState!=='live')return;
  if(state.__zoomBusy)return;
  state.__zoomBusy=true;
  try{
    const caps=state.callZoomCaps||getCallCameraZoomCaps(raw);
    const min=caps.min,max=caps.max;
    const z=Math.min(max,Math.max(min,Number(value)||1));
    state.callZoomCur=z;
    state.callZoomEffective=z;
    if(state.callCamFacing==='environment')state.callZoomEnv=z; else state.callZoomUser=z;
    // 1) try native (peer-visible only if camera honors it)
    try{ await raw.applyConstraints({zoom:z}); }catch(e){
      try{ await raw.applyConstraints({advanced:[{zoom:z}]}); }catch{}
    }
    // verify native applied (not badge-only)
    let nativeApplied=false;
    try{
      const s=raw.getSettings?.()||{};
      if(typeof s.zoom==='number'&&Math.abs(s.zoom-z)<0.6)nativeApplied=true;
    }catch{}
    // 2) ALWAYS drive canvas crop so peer sees real zoom even if camera ignores it
    try{ drawCallZoomFrame(); }catch{}
    // keep local preview in sync (it shows canvas stream; if fallback raw, force via canvas)
    try{
      const lv=$('#voice-call-local-video');
      if(lv)lv.setAttribute('data-zoom',String(z));
    }catch{}
    updateCallZoomUI();
    try{
      const lbl=state.callState==='connected'?'Connected':state.callState==='outgoing'?'Calling\u2026':'Connecting\u2026';
      showCallPanel(lbl,'Zoom '+(z.toFixed(1))+'\u00d7'+(nativeApplied?'':' (digital)'));
    }catch{}
    try{console.log('[v52 zoom] applied',z,'nativeApplied',nativeApplied,'canvasZoom',state.callZoomEffective);}catch{}
  }catch(e){try{console.warn('Zoom failed:',e&&e.message?e.message:e);}catch{}}
  finally{state.__zoomBusy=false;}
}
function setCallZoom(v){applyCallZoom(v).catch(()=>{});}
function zoomInCall(){const z=(state.callZoomCur||1)+(state.callZoomStep||0.5);setCallZoom(z);}
function zoomOutCall(){const z=(state.callZoomCur||1)-(state.callZoomStep||0.5);setCallZoom(Math.max(state.callZoomMin||1,z));}
function bindCallZoomPinch(){
  if(window.__ethiogramZoomHook)return;window.__ethiogramZoomHook=true;
  try{
    const lv=document.getElementById('voice-call-local-video');
    if(!lv)return;
    let pinchStartDist=0,pinchStartZoom=1,lastApplyAt=0;
    lv.addEventListener('touchstart',(e)=>{try{
      if(e.touches&&e.touches.length===2){
        const dx=e.touches[0].clientX-e.touches[1].clientX,dy=e.touches[0].clientY-e.touches[1].clientY;
        pinchStartDist=Math.hypot(dx,dy); pinchStartZoom=state.callZoomCur||1; state.pinchDist=pinchStartDist;
      }}catch{}},{passive:true});
    lv.addEventListener('touchmove',(e)=>{try{
      if(e.touches&&e.touches.length===2&&state.callVideoOn&&(state.callVideoTrack||state.callVideoRawTrack)&&((state.callVideoRawTrack&&state.callVideoRawTrack.readyState==='live')||(state.callVideoTrack&&state.callVideoTrack.readyState==='live'))){
        e.preventDefault();
        const dx=e.touches[0].clientX-e.touches[1].clientX,dy=e.touches[0].clientY-e.touches[1].clientY;
        const d=Math.hypot(dx,dy);
        if(pinchStartDist&&d&&d>30){
          const ratio=d/pinchStartDist; // <1 pinch in, >1 pinch out
          const caps=state.callZoomCaps||{min:1,max:4};
          let nz=pinchStartZoom*ratio;
          nz=Math.min(caps.max||4,Math.max(caps.min||1,nz));
          // quantize to 0.1 for smoothness, apply throttled but never badge-only
          nz=Math.round(nz*10)/10;
          const now=Date.now();
          if(now-lastApplyAt>80||Math.abs(nz-(state.callZoomCur||1))>0.25){
            lastApplyAt=now;
            setCallZoom(nz);
          } else if(Math.abs(nz-(state.callZoomCur||1))>0.05){
            // immediate canvas-only update for responsiveness
            state.callZoomCur=nz; state.callZoomEffective=nz;
            if(state.callCamFacing==='environment')state.callZoomEnv=nz; else state.callZoomUser=nz;
            try{drawCallZoomFrame();updateCallZoomUI();}catch{}
          }
        }
      }}catch{}},{passive:false});
    lv.addEventListener('touchend',()=>{pinchStartDist=0;});
    lv.addEventListener('dblclick',()=>{try{setCallZoom(1);}catch{}});
  }catch{}
}
async function applyCallAutoQuality(tier,reason){
  try{
    if(!state.callPc||!state.callVideoSender||!state.callVideoOn)return;
    const _zv=state.callZoomVidEl; const size=getCallCanvasSizeForTier(tier, _zv&&_zv.videoWidth, _zv&&_zv.videoHeight);
    state.callQualityTier=tier; // v54: tier resize keeps source aspect
    // resize canvas + replace track if size differs materially
    try{
      const cv=state.callZoomCanvas;
      if(cv&&(cv.width!==size.w||cv.height!==size.h)&&state.callVideoRawTrack){
        cv.width=size.w; cv.height=size.h;
        drawCallZoomFrame();
        try{
          if(typeof cv.captureStream==='function'){
            const cs=cv.captureStream(size.fps);
            const nt=cs.getVideoTracks()[0];
            if(nt&&state.callVideoSender){
              try{ await state.callVideoSender.replaceTrack(nt); }catch{}
              const oldT=state.callZoomCanvasTrack; try{if(oldT&&oldT!==nt)oldT.stop();}catch{}
              state.callZoomCanvasTrack=nt; state.callVideoTrack=nt;
              try{
                const lv=$('#voice-call-local-video');
                if(lv){ lv.srcObject=new MediaStream([nt]); lv.play?.().catch(()=>{}); }
              }catch{}
            }
          }
        }catch(e){try{console.warn('Auto quality track replace failed',e&&e.message?e.message:e);}catch{}}
      }
    }catch{}
    // sender params (bitrate/fps)
    try{
      const params=state.callVideoSender.getParameters?.();
      if(params){
        params.encodings=params.encodings&&params.encodings.length?params.encodings:[{}];
        params.encodings[0].maxBitrate=size.bitrate;
        try{params.encodings[0].maxFramerate=size.fps;}catch{}
        try{ await state.callVideoSender.setParameters(params); }catch{}
      }
    }catch{}
    // camera intelligence: auto exposure / white balance / focus on raw track
    try{
      if(state.callVideoRawTrack){
        const cons={};
        try{
          const caps=state.callVideoRawTrack.getCapabilities?.()||{};
          if(caps.focusMode)cons.focusMode='continuous';
          if(caps.whiteBalanceMode)cons.whiteBalanceMode='continuous';
          if(caps.exposureMode)cons.exposureMode='continuous';
        }catch{}
        if(Object.keys(cons).length)try{await state.callVideoRawTrack.applyConstraints(cons);}catch{}
        try{await state.callVideoRawTrack.applyConstraints({frameRate:size.fps});}catch{} // v54: no forced w/h on raw track — canvas tier handles size, preserving aspect
      }
    }catch{}
    try{console.log('[v52 auto quality] tier',tier,'reason',reason||'auto');}catch{}
    updateCallQualityBadge();
  }catch(e){try{console.warn('applyCallAutoQuality failed',e&&e.message?e.message:e);}catch{}}
}
function updateCallQualityBadge(){
  try{
    const q=$('#voice-call-quality');
    if(!q)return;
    const show=state.callState==='connected'&&(state.callVideoOn||state.callRemoteVideoOn);
    q.hidden=!show;
    if(show){
      const tier=state.callQualityTier||'720p';
      q.textContent='Auto '+tier;
      q.classList.remove('is-good','is-fair','is-poor'); q.classList.add('is-good');
    }
  }catch{}
}
async function pollCallQualityAuto(){
  try{
    if(!state.callPc||state.callState!=='connected'||!state.callVideoOn)return;
    if(typeof state.callPc.getStats!=='function')return;
    const stats=await state.callPc.getStats();
    let avail=null, loss=null, jitter=null, rtt=null, bytesSent=0, prevBytes=-1, framesDropped=0;
    try{ prevBytes=state.__v52PrevBytes||-1; }catch{}
    try{
      const handle=(s)=>{
        if(!s)return;
        if(s.type==='candidate-pair'&&typeof s.availableOutgoingBitrate==='number')avail=s.availableOutgoingBitrate;
        if(s.type==='remote-inbound-rtp'&&s.kind==='video'){
          if(typeof s.packetsLost==='number'&&typeof s.packetsReceived==='number'){
            const tot=s.packetsLost+s.packetsReceived;
            if(tot>0)loss=s.packetsLost/tot;
          }
          if(typeof s.jitter==='number')jitter=s.jitter;
        }
        if(s.type==='outbound-rtp'&&s.kind==='video'&&typeof s.bytesSent==='number')bytesSent=s.bytesSent;
        if(s.type==='candidate-pair'&&typeof s.currentRoundTripTime==='number')rtt=s.currentRoundTripTime;
      };
      if(typeof stats.forEach==='function')stats.forEach(handle);
      else if(typeof stats.values==='function'){for(const s of stats.values())handle(s);}
    }catch{}
    try{ state.__v52PrevBytes=bytesSent; }catch{}
    if(!state.callQualityAuto)return;
    const cur=state.callQualityTier||'720p';
    let next=cur;
    // adaptive: good bandwidth -> 720p, medium -> 540p, poor -> 360p with hysteresis
    if(avail!==null){
      if(avail>1800000&&((loss===null||loss<0.02)))next='720p';
      else if(avail>900000&&((loss===null||loss<0.05)))next='540p';
      else if(avail<700000||(loss!==null&&loss>0.08))next='360p';
    } else {
      // fallback to rtt/loss
      if(loss!==null&&loss>0.08)next='360p';
      else if(loss!==null&&loss>0.04&&cur==='720p')next='540p';
      else if((loss===null||loss<0.01)&&(rtt===null||rtt<0.25))next='720p';
    }
    if(next!==cur){
      // require stability: apply immediately (interval is 2s, hysteresis via avail thresholds)
      await applyCallAutoQuality(next,'getStats avail='+avail+' loss='+loss);
    } else {
      updateCallQualityBadge();
    }
  }catch(e){try{console.warn('pollCallQualityAuto failed',e&&e.message?e.message:e);}catch{}}
}
function startCallAutoQualityLoop(){
  try{
    stopCallAutoQualityLoop();
    pollCallQualityAuto();
    state.callQualityTimerAuto=setInterval(()=>{pollCallQualityAuto().catch(()=>{});},2000);
  }catch{}
}
function stopCallAutoQualityLoop(){
  try{ if(state.callQualityTimerAuto){clearInterval(state.callQualityTimerAuto); state.callQualityTimerAuto=null;} }catch{}
}
async function setupCallAudioEnhancer(){
  try{
    if(state.callAudioEnhanced)return state.callAudioEnhancedTrack;
    if(!state.callPc||!state.callLocalStream)return null;
    const rawAudio=state.callLocalStream.getAudioTracks()[0];
    if(!rawAudio||rawAudio.readyState!=='live')return null;
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return null;
    let ctx=state.callAudioCtx;
    if(!ctx||ctx.state==='closed'){
      try{ ctx=new AC({sampleRate:48000,latencyHint:'interactive'}); }catch{ ctx=new AC(); }
      state.callAudioCtx=ctx;
    }
    try{ if(ctx.state==='suspended')await ctx.resume(); }catch{}
    const source=ctx.createMediaStreamSource(new MediaStream([rawAudio]));
    const hp=ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=80; hp.Q.value=0.7;
    const eq1=ctx.createBiquadFilter(); eq1.type='peaking'; eq1.frequency.value=200; eq1.Q.value=0.9; eq1.gain.value=3;
    const eq2=ctx.createBiquadFilter(); eq2.type='peaking'; eq2.frequency.value=400; eq2.Q.value=0.9; eq2.gain.value=-1;
    const comp=ctx.createDynamicsCompressor();
    comp.threshold.value=-24; comp.ratio.value=4; comp.attack.value=0.003; comp.release.value=0.2; comp.knee.value=18;
    const gain=ctx.createGain(); gain.gain.value=1.4;
    const dest=ctx.createMediaStreamDestination();
    try{ source.connect(hp); hp.connect(eq1); eq1.connect(eq2); eq2.connect(comp); comp.connect(gain); gain.connect(dest); }catch(e){console.warn('audio chain connect failed',e); return null;}
    const enhancedTrack=dest.stream.getAudioTracks()[0];
    if(!enhancedTrack)return null;
    // replace on PC
    try{
      const sender=state.callPc.getSenders().find(s=>s.track&&s.track.kind==='audio');
      if(sender){ await sender.replaceTrack(enhancedTrack); }
      else { try{state.callPc.addTrack(enhancedTrack,state.callLocalStream);}catch{} }
    }catch(e){try{console.warn('audio replaceTrack failed',e&&e.message?e.message:e);}catch{}}
    // mute handling: keep enabled in sync
    try{ enhancedTrack.enabled=!state.callMuted; }catch{}
    state.callAudioEnhancedTrack=enhancedTrack;
    state.callAudioEnhancer={source,hp,eq1,eq2,comp,gain,dest};
    state.callAudioEnhanced=true;
    try{console.log('[v52 audio enhancer] active sampleRate',ctx.sampleRate);}catch{}
    return enhancedTrack;
  }catch(e){try{console.warn('setupCallAudioEnhancer failed',e&&e.message?e.message:e);}catch{} return null;}
}
function teardownCallAudioEnhancer(){
  try{
    const n=state.callAudioEnhancer;
    if(n){ try{n.source.disconnect();}catch{} try{n.hp.disconnect();}catch{} try{n.eq1.disconnect();}catch{} try{n.eq2.disconnect();}catch{} try{n.comp.disconnect();}catch{} try{n.gain.disconnect();}catch{} try{n.dest.disconnect();}catch{} }
    try{ if(state.callAudioEnhancedTrack)state.callAudioEnhancedTrack.stop(); }catch{}
    try{ if(state.callAudioCtx){ /* keep ctx, just suspend? do not close to avoid breaking ring */ } }catch{}
  }catch{}
  state.callAudioEnhancer=null; state.callAudioEnhancedTrack=null; state.callAudioEnhanced=false;
}

async function toggleCallVideo(){
 if(!callIsActive()||state.callState==='incoming')return;
 if(state.__videoBusy)return; state.__videoBusy=true;
 try{
  if(state.callVideoOn&&state.callVideoTrack){
   try{stopCallZoomPipeline();}catch{}
   try{state.callPc?.getSenders?.().forEach(s=>{if(s.track===state.callVideoTrack)try{state.callPc.removeTrack(s);}catch{}});}catch{}
   try{state.callVideoTrack.stop();}catch{}
   try{if(state.callVideoRawTrack&&state.callVideoRawTrack!==state.callVideoTrack)state.callVideoRawTrack.stop();}catch{}
   state.callVideoTrack=null;state.callVideoRawTrack=null;state.callVideoSender=null;state.callVideoOn=false;
   try{if(state.callPc&&(state.callState==='connected'||state.callState==='connecting'))await renegotiateCall();}catch{}
   try{const lv=$('#voice-call-local-video');if(lv){lv.pause?.();lv.srcObject=null;lv.hidden=true;}}catch{}
   await stopAllCallVideoTracks(900); // v55: let the camera hardware release before a possible quick re-open
  }else{
   const lbl=state.callState==='connected'?'Connected':state.callState==='outgoing'?'Calling…':'Connecting…';
   showCallPanel(lbl,'Opening camera…');
   let stream=null;
   stream=await getCallCamera(state.callCamFacing); // v55: single-flight + internal retries
   const rawTrack=stream.getVideoTracks()[0];
   if(!rawTrack||rawTrack.readyState==='ended')throw Error('No camera available.');
   state.callVideoRawTrack=rawTrack;
    try{ window.__ethiogramLastCameraOpen=Date.now(); }catch{}
    // v58 safety watchdog: if the call ends (or the panel is hidden) while tracks
    // are still live, force-release within 5s even if some cleanup path was missed.
    try{
      clearTimeout(window.__cameraSafetyTimer);
      window.__cameraSafetyTimer=setTimeout(async()=>{
        try{
          const liveTracks=[];
          try{state.callLocalStream&&state.callLocalStream.getVideoTracks().forEach(t=>{if(t.readyState!=='ended')liveTracks.push(t);});}catch{}
          try{if(state.callVideoRawTrack&&state.callVideoRawTrack.readyState!=='ended')liveTracks.push(state.callVideoRawTrack);}catch{}
          const _active=!!(state.callId&&state.callState&&['outgoing','incoming','connecting','connected'].includes(state.callState));
          if(!_active&&liveTracks.length){await releaseAllCallTracks('safety-watchdog');}
        }catch{}
      },5000);
    }catch{}
   try{refreshCallZoomCaps();const stored=state.callCamFacing==="environment"?state.callZoomEnv:state.callZoomUser;const caps0=state.callZoomCaps||{min:1,max:4};const z0=Math.min(caps0.max||4,Math.max(caps0.min||1,stored||1));state.callZoomCur=z0;state.callZoomEffective=z0;}catch(e){try{console.warn("Zoom init failed:",e&&e.message?e.message:e);}catch{}}
   try{await probeCallZoomSupport(rawTrack);}catch{}
   let effTrack2=rawTrack;
   try{const piped2=await ensureCallZoomPipeline(rawTrack);if(piped2)effTrack2=piped2;}catch(e){try{console.warn("Zoom pipeline open failed:",e&&e.message?e.message:e);}catch{}}
   state.callVideoTrack=effTrack2;state.callVideoOn=true;
   try{await applyCallZoom(state.callZoomCur||1);}catch(e){try{console.warn("Zoom apply on open failed:",e&&e.message?e.message:e);}catch{}}
   try{await applyCallAutoQuality(state.callQualityTier||'720p','open');}catch{}
   if(state.callPc){
    try{state.callVideoSender=state.callPc.addTrack(effTrack2,new MediaStream([effTrack2]));}catch(e){console.warn('Video track add failed:',e?.message||e);}
   }
   try{if(state.callPc&&(state.callState==='connected'||state.callState==='connecting'))await renegotiateCall();}catch{}
   try{const lv=$('#voice-call-local-video');if(lv){lv.srcObject=new MediaStream([effTrack2]);lv.hidden=false;lv.muted=true;lv.playsInline=true;lv.setAttribute('playsinline','');lv.setAttribute('muted','');lv.play?.().catch(()=>{});}}catch{}
   try{rawTrack.addEventListener?.('ended',()=>{if(state.callVideoRawTrack===rawTrack){state.callVideoOn=false;showCallPanel(state.callState==='connected'?'Connected':'Calling…','Camera stopped. Tap Video to reopen.');}});}catch{}
  }
  requestCallProximity();
 }catch(e){
  state.callVideoOn=false;state.callVideoTrack=null;
  try{const lv=$('#voice-call-local-video');if(lv){lv.srcObject=null;lv.hidden=true;}}catch{}
  const msg=e?.message||'Could not open the camera. Tap Video to retry.';
  try{$('#voice-call-detail').textContent=msg;}catch{}
  try{console.warn('Video open failed:',e?.name||'',e?.message||e);}catch{}
  state.__videoBusy=false;return;
 }
 state.__videoBusy=false;
 showCallPanel(state.callState==='connected'?'Connected':state.callState==='outgoing'?'Calling…':'Connecting…',state.callVideoOn?'Video on — camera open.':'Video off.');
}
if(!window.__ethiogramPipKeyHook){window.__ethiogramPipKeyHook=true;document.addEventListener('keydown',e=>{try{const el=document.activeElement;if(el&&el.id==='voice-call-local-video'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();swapCallView();}}catch{}});} if(!window.__ethiogramWakeLockHook){window.__ethiogramWakeLockHook=true;document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&state.callState==='connected'&&state.callSpeaker===false&&!state.callVideoOn&&!state.callProxNative)requestCallProximity();});}

function stopCallMedia(){try{closeCallMore();}catch(e){}try{clearCallConnectingTimeout();}catch(e){}try{setCallDiag({ice:'idle',signaling:'idle',connection:'idle',lastError:'',retry:0});}catch(e){}
  try{clearTimeout(state.__callStartWatchdog);state.__callStartWatchdog=null;}catch{}
  try{clearTimeout(window.__cameraSafetyTimer);window.__cameraSafetyTimer=null;}catch{}
  try{state.__camReleasePromise=releaseAllCallTracks('stopCallMedia');}catch{}
  stopCallRing();releaseCallProximity();try{window.EthiogramVoice?.exitCallAudio?.();}catch{} try{stopCallZoomPipeline();}catch{} try{stopCallAutoQualityLoop();}catch{} try{teardownCallAudioEnhancer();}catch{} clearTimeout(state.callInviteTimer);clearTimeout(state.callDisconnectTimer);clearInterval(state.callDurationTimer);clearInterval(state.callQualityTimer);try{clearTimeout(state.callRenegTimer);}catch{}state.callRenegTimer=null;try{stopCallSignalsPolling();}catch(e){}try{stopCallOfferResendLoop();}catch(e){}try{clearInterval(state.__callStatusPoll);state.__callStatusPoll=null;}catch(e){}try{state.__callSignalProcessed=null;}catch(e){}state.__renegAt=0;state.__videoBusy=false;state.callInviteTimer=state.callDisconnectTimer=state.callDurationTimer=state.callQualityTimer=null;state.callVideoSwapped=false;state.callRemoteVideoOn=false;try{const _q=$('#voice-call-quality');if(_q)_q.hidden=true;}catch{}try{state.callPc?.close();}catch{}state.callPc=null;if(state.callLocalStream){state.callLocalStream.getTracks().forEach(t=>t.stop());state.callLocalStream=null;}if(state.callRemoteStream){state.callRemoteStream.getTracks().forEach(t=>t.stop());state.callRemoteStream=null;}const a=$('#voice-call-remote');if(a){a.pause();a.srcObject=null;}state.callMuted=false;state.callCandidates=[];state.callVideoOn=false;state.callVideoSender=null;if(state.callVideoTrack){try{state.callVideoTrack.stop();}catch{}state.callVideoTrack=null;}try{if(state.callVideoRawTrack){try{state.callVideoRawTrack.stop();}catch{}state.callVideoRawTrack=null;}}catch{}try{const lv=$('#voice-call-local-video');if(lv){try{lv.pause?.();}catch{}lv.srcObject=null;lv.hidden=true;}}catch{}try{const rv=$('#voice-call-remote-video');if(rv){try{rv.pause?.();}catch{}rv.srcObject=null;rv.hidden=true;}}catch{}}
async function sendCallPushNotification(kind,callId){try{if(!callId||!live)return;await supabase.functions.invoke('push-broadcast',{body:{call_notification:{call_id:callId,kind}}});}catch(e){console.warn('Call push failed:',e);}}
async function sendVoiceCallSignal(peer,type,id,extra={}){let _rtOk=false;for(let _a=0;_a<2;_a++){const c=state.callChannels.get(peer);if(!c||!state.callChannelReady.has(peer)||!state.user||!navigator.onLine){if(_a===0){try{await waitForCallChannel(peer,3000);}catch{}}continue;}try{const ok=(await c.send({type:'broadcast',event:'call-signal',payload:{type,callId:id,from:state.user.id,to:peer,at:Date.now(),...extra}}))==='ok';if(ok){_rtOk=true;break;}}catch(e){console.warn('Call signal failed:',e);}await new Promise(_r=>setTimeout(_r,700));}let _dbOk=false;try{_dbOk=await persistCallSignal(peer,type,id,extra);}catch(e){}return _rtOk||_dbOk;}
function callTopic(peer){return `ethiogram:call:${[state.user.id,peer].sort().join(':')}`;}
function startCallChannel(peer){if(!live||!state.user||!peer||peer===state.user.id||state.callChannels.has(peer)||!navigator.onLine||state.blocked.has(peer)||state.blockedBy.has(peer))return;try{const ch=supabase.channel(callTopic(peer),{config:{private:true}});state.callChannels.set(peer,ch);state.callChannelReady.delete(peer);ch.on('broadcast',{event:'call-signal'},({payload})=>handleVoiceCallSignal(payload,peer));ch.subscribe(status=>{if(status==='SUBSCRIBED'){state.callChannelReady.add(peer);try{window.__ethiogramCallRetry&&window.__ethiogramCallRetry.delete(peer);}catch{}}if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){state.callChannelReady.delete(peer);if(state.callChannels.get(peer)===ch)state.callChannels.delete(peer);try{supabase.removeChannel(ch);}catch{}if(callIsActive()&&state.callPeerId===peer&&status!=='CLOSED')endVoiceCall('failed','Call connection was lost.',false);try{window.__ethiogramCallRetry=window.__ethiogramCallRetry||new Map();const _n=(window.__ethiogramCallRetry.get(peer)||0)+1;if(_n<=4){window.__ethiogramCallRetry.set(peer,_n);setTimeout(()=>{if(navigator.onLine&&!state.blocked.has(peer)&&!state.blockedBy.has(peer)&&!state.callChannels.has(peer)&&['messages','calls'].includes(state.screen))startCallChannel(peer);},1200*_n);}}catch{}}});}catch(e){console.warn('startCallChannel failed',e);}}
async function waitForCallChannel(peer,timeout=12000){const started=Date.now();if(!state.callChannels.has(peer))try{startCallChannel(peer);}catch{}while(Date.now()-started<timeout){if(state.callChannelReady.has(peer))return true;if(!navigator.onLine)return false;if(!state.callChannels.has(peer)){try{startCallChannel(peer);}catch{}await new Promise(resolve=>setTimeout(resolve,800));continue;}await new Promise(resolve=>setTimeout(resolve,100));}return state.callChannelReady.has(peer);}
function syncCallChannels(){if(!live||!state.user||!['messages','calls'].includes(state.screen))return;const recent=[...new Set(state.dmRows.map(directPeer).filter(id=>id&&id!==state.user.id&&!state.blocked.has(id)&&!state.blockedBy.has(id)))];const peers=[...new Set([state.dmPeerId,...recent].filter(Boolean))].slice(0,30);for(const id of peers)startCallChannel(id);for(const [id,ch] of state.callChannels){if(!peers.includes(id)&&id!==state.callPeerId){state.callChannels.delete(id);state.callChannelReady.delete(id);try{supabase.removeChannel(ch);}catch{}}}}
function ethiogramCallIdFromHash(){try{const h=location.hash||'';const m=h.match(/[?&]call=([0-9a-fA-F-]{36})/);return m?m[1]:null;}catch{return null;}}
async function showIncomingCallUI(peer,callId){if(!peer||!callId||callIsActive())return; try{ const _fwd=await checkCallForwarding(peer, callId); if(_fwd) return; }catch(e){} try{const record=await supabase.from('direct_calls').select('id,caller_id,recipient_id,status,created_at').eq('id',callId).maybeSingle();if(record.error||!record.data||record.data.caller_id!==peer||record.data.recipient_id!==state.user.id||record.data.status!=='ringing')return;if(Date.now()-new Date(record.data.created_at).getTime()>70000)return;if(!state.callChannels.has(peer))startCallChannel(peer);state.callPeerId=peer;state.callId=callId;state.callRole='callee';state.callState='incoming';try{startCallSignalsPolling();}catch(e){}const name=profileOf(peer).display_name||profileOf(peer).username||'A member';$('#voice-call-incoming-title').textContent='Incoming audio call';$('#voice-call-incoming-from').textContent=`${name} is calling you. Tap Accept to talk.`;hideIncomingCallDialog();showCallPanel('Incoming call',`From ${name}`);startCallRing('incoming');clearTimeout(state.callInviteTimer);state.callInviteTimer=setTimeout(()=>{if(state.callState==='incoming'&&state.callId===callId){sendVoiceCallSignal(peer,'decline',callId,{reason:'no_answer'});endVoiceCall('missed','Missed call.',false);}},45000);}catch(e){console.warn('showIncomingCallUI failed',e);}}
async function pollIncomingCall(){if(!live||!state.user||!navigator.onLine||callIsActive())return;try{const hashId=ethiogramCallIdFromHash();if(hashId){const r=await supabase.from('direct_calls').select('id,caller_id,recipient_id,status').eq('id',hashId).maybeSingle();if(r.data&&r.data.recipient_id===state.user.id){if(r.data.status==='ringing'){await showIncomingCallUI(r.data.caller_id,r.data.id);return;}if(r.data.status==='missed'){if(Number.isFinite(state.missedCallCount))state.missedCallCount+=1;updateBadges();await renderCalls();await refreshBadgeCounts();return;}}}const {data}=await supabase.from('direct_calls').select('id,caller_id,recipient_id,status,created_at').eq('recipient_id',state.user.id).eq('status','ringing').order('created_at',{ascending:false}).limit(1);if(data&&data.length){const row=data[0];if(Date.now()-new Date(row.created_at).getTime()<70000){await showIncomingCallUI(row.caller_id,row.id);}} }catch(e){console.warn('pollIncomingCall failed',e);}}
// v58: zombie-camera release on background / pagehide / unload + native onPause bridge.
// The old code only listened to visibilitychange for badges, never for camera.
// On hidden, stop VIDEO tracks immediately (audio can linger only while call is
// active; pagehide/beforeunload stop everything synchronously).
if(!window.__ethiogramV58Hooks){
  window.__ethiogramV58Hooks=true;
  document.addEventListener('visibilitychange',()=>{
    try{
      if(document.hidden){
        try{console.warn('[v58] hidden — releasing video tracks');}catch{}
        try{window.__ethiogramStopCamera&&window.__ethiogramStopCamera('hidden');}catch{}
        try{stopAllCallVideoTracks(0);}catch{}
      }else{
        try{if(callIsActive()&&state.callState==='connected'&&!state.callVideoOn){showCallPanel('Connected','Welcome back. Audio continues.');}else if(callIsActive()&&state.callState==='connected'&&state.callVideoOn){showCallPanel('Connected','Camera paused while away. Tap Video to resume.');}}catch(e){}
        try{if(callIsActive()){try{startCallSignalsPolling();}catch(e){}try{pollCallSignalsDB().catch(function(){});}catch(e){}}}catch(e){}
      }
    }catch{}
  });
  window.addEventListener('pagehide',()=>{
    try{window.__ethiogramStopCameraSync&&window.__ethiogramStopCameraSync();}catch{}
    try{releaseAllCallTracks('pagehide');}catch{}
  },true);
  window.addEventListener('beforeunload',()=>{
    try{window.__ethiogramStopCameraSync&&window.__ethiogramStopCameraSync();}catch{}
  },true);
  // watchdog: every 15s, if we are NOT on an active call but a camera track is live, kill it.
  try{
    setInterval(async()=>{
      try{
        if(document.hidden)return;
        const _active=!!(state.callId&&state.callState&&['outgoing','incoming','connecting','connected'].includes(state.callState));
        if(_active)return;
        const _live=!!((state.callVideoRawTrack&&state.callVideoRawTrack.readyState!=='ended')||(state.callVideoTrack&&state.callVideoTrack.readyState!=='ended')||(state.callZoomCanvasTrack&&state.callZoomCanvasTrack.readyState!=='ended'));
        if(_live)await releaseAllCallTracks('watchdog-15s');
      }catch{}
    },15000);
  }catch{}
  // Native MainActivity.onPause calls EthiogramVoice.releaseCameraNow() — honour it.
  try{
    if(window.EthiogramVoice&&!window.__ethiogramVoiceReleaseWrapped){
      window.__ethiogramVoiceReleaseWrapped=true;
      const _nv=window.EthiogramVoice;
      try{
        const _orig=_nv.releaseCameraNow;
        _nv.releaseCameraNow=function(reason){try{releaseAllCallTracks('native-'+(reason||'pause'));}catch{} if(typeof _orig!=='undefined')return _orig&&_orig.apply(_nv,arguments);};
      }catch{}
    }
  }catch{}
}
if(!window.__ethiogramIncomingPoll){window.__ethiogramIncomingPoll=true;setInterval(()=>{pollIncomingCall();},2000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollIncomingCall();});window.addEventListener('focus',()=>{pollIncomingCall();});}
async function getCallMic(){try{window.EthiogramVoice?.requestMicPermission?.();}catch{} try{if(window.EthiogramVoice&&window.EthiogramVoice.isMicPermissionGranted){for(let _pm=0;_pm<20;_pm++){if(window.EthiogramVoice.isMicPermissionGranted()==='granted')break;await new Promise(_r=>setTimeout(_r,500));}}}catch{} if(!navigator.mediaDevices?.getUserMedia)throw Error('This browser cannot access the microphone. Try a current browser such as Chrome.');const attempts=[{audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1,noiseSuppressionGain:1},video:false},{audio:true,video:false},{audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false}];let lastErr=null;for(const c of attempts){try{return await navigator.mediaDevices.getUserMedia(c);}catch(e){lastErr=e;if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(e?.name))break;if(e?.name==='NotFoundError'||e?.name==='OverconstrainedError')continue;break;}}const e=lastErr||new Error('Unknown');if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(e?.name))throw Error('Microphone access was denied ('+e.name+'). Allow microphone for Ethiogram in Android Settings > Apps > Ethiogram > Permissions, then try again.');if(e?.name==='NotFoundError')throw Error('No microphone was found on this device.');if(e?.name==='NotReadableError')throw Error('Microphone is busy or blocked by the system ('+e.name+'). Close other apps using the mic, wait a few seconds, then try again.');throw Error('Could not start the microphone ('+(e?.name||'Error')+'). Check device permission and try again.');}
function validCallSignal(p,peer){return p&&typeof p==='object'&&p.from===peer&&p.to===state.user?.id&&typeof p.callId==='string'&&p.callId.length<80&&!state.blocked.has(peer)&&!state.blockedBy.has(peer);}
async function handleVoiceCallSignal(p,peer){ const payload=p; const fromPeer=peer; try{ const _t=payload&&payload.type; if(_t&&_t.startsWith('group-')){ await handleGroupSignal(payload, fromPeer); return; } if(_t==='group-offer'||_t==='group-answer'||_t==='group-invite'){ await handleGroupSignal(payload, fromPeer); return; } }catch(e){} 
 if(!validCallSignal(p,peer)||!navigator.onLine)return;const kinds=new Set(['invite','accept','decline','busy','hangup','offer','answer','candidate','reneg-offer','reneg-answer']);if(!kinds.has(p.type))return; if(v69WasProcessed(p))return; v69MarkProcessed(p);
 if(p.type==='invite'){
  const record=await supabase.from('direct_calls').select('id,caller_id,recipient_id,status').eq('id',p.callId).maybeSingle();if(record.error||!record.data||record.data.caller_id!==peer||record.data.recipient_id!==state.user.id||record.data.status!=='ringing')return;
  if(Date.now()-Number(p.at||0)>60000||Date.now()<Number(p.at||0)-30000)return;
  if(callIsActive()){if(p.callId!==state.callId){showWaiting(peer,p.callId);await sendVoiceCallSignal(peer,'busy',p.callId,{waiting:true});}return;}
  state.callPeerId=peer;state.callId=p.callId;state.callRole='callee';state.callState='incoming';try{startCallSignalsPolling();}catch(e){}const name=profileOf(peer).display_name||profileOf(peer).username||'A member';$('#voice-call-incoming-title').textContent='Incoming audio call';$('#voice-call-incoming-from').textContent=`${name} is calling you in this chat.`;hideIncomingCallDialog();showCallPanel('Incoming call',`From ${name}`);startCallRing('incoming');clearTimeout(state.callInviteTimer);state.callInviteTimer=setTimeout(()=>{if(state.callState==='incoming'&&state.callId===p.callId){sendVoiceCallSignal(peer,'decline',p.callId,{reason:'no_answer'});endVoiceCall('missed','Missed call.',false);}},45000);return;
 }
 if(p.callId!==state.callId||peer!==state.callPeerId)return;
 if(p.type==='accept'&&state.callState==='outgoing'&&state.callRole==='caller'){
  clearTimeout(state.callInviteTimer);stopCallRing();state.callState='connecting';showCallPanel('Connecting…','Setting up private audio.');try{state.callLocalStream=await withTimeout(getCallMic(),20000,'Microphone');state.callLocalStream.getAudioTracks().forEach(t=>t.enabled=false);await createCallPc(peer);try{requestCallProximity();}catch{}const offer=await state.callPc.createOffer();await state.callPc.setLocalDescription(offer);if(!await sendVoiceCallSignal(peer,'offer',state.callId,{sdp:state.callPc.localDescription?.toJSON?.()||state.callPc.localDescription}))throw Error('Could not send setup. Check your connection.');try{startCallSignalsPolling();}catch(e){}try{startCallOfferResendLoop();}catch(e){}}catch(e){showCallPanel('Call failed',e?.message||'Could not start the call.');await endVoiceCall('failed',e?.message||'Call setup failed.',true);}return;
 }
 if(p.type==='decline'){endVoiceCall(p.reason==='no_answer'?'missed':'declined',p.reason==='no_answer'?'No answer.':'Call declined.',false);return;}if(p.type==='busy'){endVoiceCall('busy','The other person is already on a call.',false);return;}if(p.type==='hangup'){endVoiceCall('ended','The other person ended the call.',false);return;}
 if(p.type==='offer'&&state.callRole==='callee'&&state.callState==='connecting'){if(p.sdp?.type!=='offer'||typeof p.sdp.sdp!=='string'||p.sdp.sdp.length>30000)return;try{await state.callPc.setRemoteDescription(new RTCSessionDescription(p.sdp));for(const c of state.callCandidates.splice(0))await state.callPc.addIceCandidate(new RTCIceCandidate(c));const a=await state.callPc.createAnswer();await state.callPc.setLocalDescription(a);if(!await sendVoiceCallSignal(peer,'answer',state.callId,{sdp:state.callPc.localDescription?.toJSON?.()||state.callPc.localDescription}))throw Error('Could not send setup.');}catch(e){showCallPanel('Call failed',e?.message||'Could not connect.');await endVoiceCall('failed','Call setup failed.',true);}return;}
 if(p.type==='answer'&&state.callRole==='caller'&&state.callState==='connecting'){if(p.sdp?.type!=='answer'||typeof p.sdp.sdp!=='string'||p.sdp.sdp.length>30000)return;try{await state.callPc.setRemoteDescription(new RTCSessionDescription(p.sdp));for(const c of state.callCandidates.splice(0))await state.callPc.addIceCandidate(new RTCIceCandidate(c));}catch{await endVoiceCall('failed','Could not connect the call.',true);}return;}
 if(p.type==='candidate'&&p.candidate&&typeof p.candidate.candidate==='string'&&p.candidate.candidate.length<5000){if(state.callPc?.remoteDescription){try{await state.callPc.addIceCandidate(new RTCIceCandidate(p.candidate));}catch(e){console.warn('Could not add network candidate:',e?.message||e);}}else if(state.callCandidates.length<32)state.callCandidates.push(p.candidate);}
 if(p.type==='reneg-offer'&&(state.callState==='connected'||state.callState==='connecting')){if(p.sdp?.type!=='offer'||typeof p.sdp.sdp!=='string'||p.sdp.sdp.length>30000||!state.callPc)return;try{await state.callPc.setRemoteDescription(new RTCSessionDescription(p.sdp));for(const c of state.callCandidates.splice(0))await state.callPc.addIceCandidate(new RTCIceCandidate(c));const _a=await state.callPc.createAnswer();await state.callPc.setLocalDescription(_a);await sendVoiceCallSignal(peer,'reneg-answer',state.callId,{sdp:state.callPc.localDescription?.toJSON?.()||state.callPc.localDescription});}catch(e){try{console.warn('Mid-call reneg offer failed:',e?.message||e);}catch{}}return;}
 if(p.type==='reneg-answer'&&(state.callState==='connected'||state.callState==='connecting')){if(p.sdp?.type!=='answer'||typeof p.sdp.sdp!=='string'||p.sdp.sdp.length>30000||!state.callPc)return;try{await state.callPc.setRemoteDescription(new RTCSessionDescription(p.sdp));for(const c of state.callCandidates.splice(0))await state.callPc.addIceCandidate(new RTCIceCandidate(c));}catch(e){try{console.warn('Mid-call reneg answer failed:',e?.message||e);}catch{}}return;}
}
async function createCallPc(peer){if(!window.RTCPeerConnection)throw Error('Voice calling is not supported in this browser.');if(!state.callLocalStream){try{state.callLocalStream=await withTimeout(getCallMic(),20000,'Microphone');}catch(e){throw new Error('Microphone unavailable: '+(e?.message||e));}}try{window.EthiogramVoice?.enterCallAudio?.();}catch{} if(state.callPc&&state.callPc.connectionState!=='closed'){try{state.callPc.close();}catch(e){}state.callPc=null;} const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'},{urls:'stun:stun2.l.google.com:19302'},{urls:'turn:openrelay.metered.ca:80',username:'openrelay',credential:'openrelay'},{urls:'turn:openrelay.metered.ca:443',username:'openrelay',credential:'openrelay'},{urls:'turns:openrelay.metered.ca:443',username:'openrelay',credential:'openrelay'}],iceTransportPolicy:(function(){try{const s=loadCallSettings();return s.relayMode==='relay'?'relay':(s.relayMode==='off'?'all':'all');}catch(e){return 'all';}})(),bundlePolicy:'max-bundle',rtcpMuxPolicy:'require'});state.callPc=pc;state.__iceRetryCount=0;try{setCallDiag({ice:'gathering',signaling:'joined'});}catch(e){}try{startCallConnectingTimeout(peer);}catch(e){}state.callLocalStream.getTracks().forEach(t=>pc.addTrack(t,state.callLocalStream));try{setTimeout(()=>{setupCallAudioEnhancer().catch(()=>{});},300);}catch{}try{if(state.callVideoOn&&state.callVideoTrack&&state.callVideoTrack.readyState!=='ended'){try{state.callVideoSender=pc.addTrack(state.callVideoTrack,new MediaStream([state.callVideoTrack]));}catch{}}}catch{}pc.onicecandidate=e=>{if(e.candidate&&callIsActive())sendVoiceCallSignal(peer,'candidate',state.callId,{candidate:e.candidate.toJSON?.()||e.candidate});};pc.onnegotiationneeded=()=>{try{if(state.callPc!==pc)return;renegotiateCall();}catch{}};pc.ontrack=e=>{if(!state.callRemoteStream)state.callRemoteStream=new MediaStream();for(const t of e.streams?.[0]?.getTracks?.()||[e.track]){if(!state.callRemoteStream.getTracks().some(x=>x.id===t.id)){state.callRemoteStream.addTrack(t);try{t.addEventListener?.('muted',()=>{try{updateCallVideoLayout();}catch{}try{showCallPanel(state.callState==='connected'?'Connected':'Connecting\u2026',state.callRemoteStream?.getVideoTracks?.().some(v=>v.readyState==='live'&&v.muted===false)?'Peer video on.':'Peer video off.');}catch{}});t.addEventListener?.('ended',()=>{try{updateCallVideoLayout();}catch{}});}catch{}}}const a=$('#voice-call-remote');if(a){a.srcObject=state.callRemoteStream;try{for(const vt of state.callRemoteStream.getVideoTracks()){if(vt.readyState==='live'&&vt.muted===false){const rv=$('#voice-call-remote-video');if(rv){rv.srcObject=state.callRemoteStream;rv.hidden=false;}break;}}}catch{}try{if(a.setSinkId&&state.callSpeaker===false)a.setSinkId('default').catch(()=>{});}catch{}a.play().catch(()=>showCallPanel('Tap to enable audio','Your browser blocked automatic playback.'));}try{updateCallVideoLayout();}catch{}try{showCallPanel(state.callState==='connected'?'Connected':'Connecting\u2026',state.callRemoteStream?.getVideoTracks?.().some(v=>v.readyState==='live'&&v.muted===false)?'Peer video on.':'Peer video off.');}catch{}};pc.onconnectionstatechange=()=>{if(state.callPc!==pc)return;if(pc.connectionState==='connected'){state.__iceRecovering=false;try{setCallDiag({ice:pc.iceConnectionState,signaling:'stable',connection:'connected',lastError:''});clearCallConnectingTimeout();}catch(e){} const _r=document.getElementById('voice-call-retry');try{if(_r)_r.hidden=true;}catch(e){} stopCallRing();requestCallProximity();state.callLocalStream?.getAudioTracks().forEach(t=>t.enabled=!state.callMuted);clearTimeout(state.callDisconnectTimer);state.callDisconnectTimer=null;if(state.callState!=='connected'){state.callState='connected';const start=Date.now();try{clearInterval(state.callDurationTimer);}catch{} state.callDurationTimer=setInterval(()=>{if(state.callState==='connected'){const s=Math.floor((Date.now()-start)/1000);showCallPanel('Connected',`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')} · ${state.callVideoOn?'Video call':'Audio only'} · Not recorded`);}},1000);}showCallPanel('Connected','00:00 · Audio only · Not recorded');try{if(!state.callQualityTimer){pollCallQuality();state.callQualityTimer=setInterval(pollCallQuality,3000);}}catch{} try{setupCallAudioEnhancer().catch(()=>{});}catch{} try{startCallAutoQualityLoop();}catch{} requestCallProximity();}else if(pc.connectionState==='disconnected'){try{setCallDiag({ice:pc.iceConnectionState,connection:pc.connectionState});}catch(e){} showCallPanel('Reconnecting\u2026','Trying to restore the call \u2014 ICE:'+(pc.iceConnectionState||'')+'.');try{pc.restartIce?.();}catch{} try{renegotiateCall().catch(()=>{});}catch{} clearTimeout(state.callDisconnectTimer);state.callDisconnectTimer=setTimeout(()=>{if(state.callPc===pc&&pc.connectionState==='disconnected'){endVoiceCall('failed','Connection lost. Try again.',false);try{notice('Connection lost. Try again.','error');}catch{}}},10000);}else if(['failed','closed'].includes(pc.connectionState)&&callIsActive()){try{setCallDiag({ice:pc.iceConnectionState,connection:pc.connectionState,lastError:'conn-failed'});}catch(e){} if(!state.__iceRecovering){state.__iceRecovering=true;showCallPanel('Reconnecting\u2026','Trying to restore the call \u2014 ICE failed. Retrying with relay.');try{pc.restartIce?.();}catch{} try{renegotiateCall().catch(()=>{});}catch{} clearTimeout(state.callDisconnectTimer);state.callDisconnectTimer=setTimeout(()=>{if(state.callPc===pc&&['failed','closed'].includes(pc.connectionState)){endVoiceCall('failed','Could not connect after retries (ICE failed). Tap Retry.',false);try{notice('Could not connect. Check your connection and try again.','error');}catch{}}},8000);}else{endVoiceCall('failed','Could not connect after retries (ICE failed). Tap Retry.',false);try{notice('Could not connect. Check your connection and try again.','error');}catch{}}} };pc.oniceconnectionstatechange=()=>{try{setCallDiag({ice:pc.iceConnectionState});}catch(e){} if(pc.iceConnectionState==='failed'){try{showCallPanel('Connecting\u2026','ICE failed \u2014 relay retrying\u2026');}catch(e){} const dd=callDiag(); if(dd.retry<3){dd.retry++; updateCallDiagUI(); try{pc.restartIce?.();}catch(e){} const delay=Math.pow(2,dd.retry)*1000; clearTimeout(state.__iceRetryTimer); state.__iceRetryTimer=setTimeout(()=>{try{renegotiateCall().catch(()=>{});}catch(e){}},delay);} } else if(pc.iceConnectionState==='checking'){try{showCallPanel('Connecting\u2026','Finding connection\u2026 ICE: checking');}catch(e){}} };pc.onicegatheringstatechange=()=>{try{setCallDiag({signaling:pc.signalingState});}catch(e){}};}
async function startVoiceCall(peerOverride){
 const peer=peerOverride||state.dmPeerId;
 if(!guard()||!live||!['messages','calls'].includes(state.screen)||!peer||!navigator.onLine){notice('Open an online private chat to start a call.','error');return;}
 if(state.blocked.has(peer)||state.blockedBy.has(peer)){notice('Calling is unavailable while either account has blocked the other.','error');return;}
 if(callIsActive()||state.__callStarting){notice('A call is already in progress.','error');return;}
 if(!window.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia){notice('Voice calling needs a current browser with microphone and WebRTC support.','error');return;}
 state.__callStarting=true; state.__endingCallId=null;
 try{await ensureCallSessionFresh();}catch(e){}
 state.callPeerId=peer;state.callRole='caller';state.callState='outgoing';
 try{
  showCallPanel('Calling…','Preparing the call.');
  const call=await withTimeout(supabase.rpc('begin_direct_call',{p_peer_id:peer}),15000,'Call start');
  if(call.error||!call.data)throw Error('Calls are available only between people who mutually follow each other and already have a private chat.');
  state.callId=call.data;try{startCallSignalsPolling();}catch(e){}
  try{await renderCalls();}catch{}
  if(state.callState!=='outgoing'||state.callPeerId!==peer)throw Error('Call was already ended.');
  showCallPanel('Requesting microphone…','You can cancel before the other person answers.');
  try{startCallChannel(peer);}catch{}
  if(!await waitForCallChannel(peer,12000)){if(state.callState!=='outgoing')throw Error('Call was already ended.');showCallPanel('Calling…','Ringing — push sent to the other device.');}
  state.callLocalStream=await withTimeout(getCallMic(),20000,'Microphone');try{setCallDiag({ice:'idle',signaling:'waiting'});}catch(e){}
  if(state.callState!=='outgoing'||state.callPeerId!==peer){stopCallMedia();return;}
  state.callLocalStream.getAudioTracks().forEach(t=>t.enabled=false);
  try{requestCallProximity();}catch{}
  showCallPanel('Calling…','Waiting for the other person to answer.');
  let inviteOk=true;
  try{inviteOk=await sendVoiceCallSignal(peer,'invite',state.callId);}catch{inviteOk=false;}
  sendCallPushNotification('incoming',state.callId);
  try{startCallRing('outgoing');}catch{}
  if(!inviteOk&&state.callState==='outgoing')showCallPanel('Calling…','Ringing — push sent to the other device.');
  state.callInviteTimer=setTimeout(()=>{if(state.callState==='outgoing'&&state.callId)endVoiceCall('missed','No answer.',true);},45000);
  // v77: accept-loss fix — poll direct_calls for accepted (in case Realtime 'accept' missed)
  try{clearInterval(state.__callStatusPoll);}catch(e){}
  state.__callStatusPoll=setInterval(async()=>{
    try{
      if(state.callState!=='outgoing'||!state.callId||state.callRole!=='caller')return;
      const {data}=await supabase.from('direct_calls').select('status').eq('id',state.callId).maybeSingle();
      if(!data)return;
      if(data.status==='accepted'){
        // simulate accept signal so caller creates PC+offer
        await handleVoiceCallSignal({type:'accept',callId:state.callId,from:state.callPeerId,to:state.user.id,at:Date.now()},state.callPeerId);
      }else if(data.status==='declined'||data.status==='missed'||data.status==='ended'||data.status==='failed'){
        endVoiceCall(data.status==='missed'?'missed':'failed',data.status==='missed'?'No answer.':'Call ended.',false);
      }
    }catch(e){}
  },2000);

  try{clearTimeout(state.__callStartWatchdog);}catch{} state.__callStartWatchdog=setTimeout(()=>{if(state.callState==='outgoing'&&state.__callStarting)endVoiceCall('failed','Call setup timed out. Try again.',false);},30000);
 }catch(e){
  if(state.callState!=='outgoing'){return;}
  await endVoiceCall('failed',e?.message||'Could not start the call.',false);
  notice(e?.message||'Could not start the call.','error');
 }finally{state.__callStarting=false;}
}
async function acceptVoiceCall(){if(state.callState!=='incoming'||!state.callPeerId)return;hideIncomingCallDialog();stopCallRing();clearTimeout(state.callInviteTimer);try{await ensureCallSessionFresh();}catch(e){}state.callState='connecting';showCallPanel('Connecting…','Allow microphone access to join the call.');try{state.callLocalStream=await withTimeout(getCallMic(),20000,'Microphone');state.callLocalStream.getAudioTracks().forEach(t=>t.enabled=false);await createCallPc(state.callPeerId);try{startCallSignalsPolling();}catch(e){}try{requestCallProximity();}catch{}const {error:acceptError}=await supabase.rpc('transition_direct_call',{p_call_id:state.callId,p_status:'accepted'});if(acceptError)throw acceptError;try{await waitForCallChannel(state.callPeerId,8000);}catch{} if(!await sendVoiceCallSignal(state.callPeerId,'accept',state.callId))await endVoiceCall('failed','Could not reach the caller. Try again.',true);}catch(e){await sendVoiceCallSignal(state.callPeerId,'decline',state.callId,{reason:'microphone_unavailable'});showCallPanel('Could not join',e?.message||'Microphone access is unavailable.');await endVoiceCall('failed',e?.message||'Microphone access is unavailable.',false);notice(e?.message||'Microphone access is unavailable.','error');}}
async function declineVoiceCall(){if(state.callState!=='incoming'||!state.callPeerId)return;const peer=state.callPeerId,id=state.callId;hideIncomingCallDialog();await sendVoiceCallSignal(peer,'decline',id,{reason:'declined'});sendCallPushNotification('ended',id);await endVoiceCall('declined','Call declined.',false,true);}
function toggleVoiceCallSpeaker(){if(!callIsActive())return;{const _n=Date.now();if(state.__spkAt&&_n-state.__spkAt<250)return;state.__spkAt=_n;}state.callSpeaker=state.callSpeaker===false?true:false;try{window.EthiogramVoice?.setSpeaker?.(state.callSpeaker);}catch{} try{const a=$('#voice-call-remote');if(a&&a.setSinkId)a.setSinkId(state.callSpeaker?'default':'').catch(()=>{});}catch{} try{requestCallProximity();}catch{} const _lbl=state.callState==='connected'?'Connected':state.callState==='outgoing'?'Calling…':'Connecting…';showCallPanel(_lbl,state.callSpeaker===false?'Speaker off — sound through earpiece.':'Speaker on.',state.callSpeaker);}
function toggleVoiceCallMute(){if(!callIsActive())return;{const _n=Date.now();if(state.__muteAt&&_n-state.__muteAt<250)return;state.__muteAt=_n;}state.callMuted=!state.callMuted;try{state.callLocalStream?.getAudioTracks?.().forEach(t=>t.enabled=!state.callMuted&&(state.callState==='connected'||state.callState==='connecting'));}catch{} const _lbl=state.callState==='connected'?'Connected':state.callState==='outgoing'?'Calling…':'Connecting…';showCallPanel(_lbl,state.callMuted?'Muted.':'Unmuted.',state.callMuted);}
async function endVoiceCall(result='ended',message='Call ended.',send=true,closeImmediately=false){
 const peer=state.callPeerId,id=state.callId,active=callIsActive();
 if(id&&active&&state.__endingCallId===id)return; if(id&&active)state.__endingCallId=id;
 if(!id&&!active){try{stopCallMedia();}catch{try{releaseAllCallTracks('early-no-id');}catch{}}hideIncomingCallDialog();hideCallPanel();
  try{const _now=Date.now(); if(!window.__lastRating || _now-window.__lastRating>4000){window.__lastRating=_now; const _dur=state.callStartedAt?Math.round((Date.now()-state.callStartedAt)/1000):0; const _q=state.callQualityTier||'720p'; showCallRating('Call ended - '+_dur+'s','Quality: '+_q);}}catch(e){}try{nav('calls');}catch{}return;}
 if(id&&!active&&['ended','missed','declined','failed','busy'].includes(result)){try{stopCallMedia();}catch{try{releaseAllCallTracks('early-inactive');}catch{}}hideIncomingCallDialog();hideCallPanel();
  try{const _now=Date.now(); if(!window.__lastRating || _now-window.__lastRating>4000){window.__lastRating=_now; const _dur=state.callStartedAt?Math.round((Date.now()-state.callStartedAt)/1000):0; const _q=state.callQualityTier||'720p'; showCallRating('Call ended - '+_dur+'s','Quality: '+_q);}}catch(e){}try{nav('calls');}catch{}return;}
 if(send&&peer&&id&&active)await sendVoiceCallSignal(peer,'hangup',id);
 let endErr=null;
 if(id&&result==='missed'){try{await supabase.rpc('mark_direct_call_missed',{p_call_id:id});}catch(e){endErr=e;}}
 if(id&&result==='missed'&&state.callRole==='caller')sendCallPushNotification('missed',id);
 if(id&&result==='missed'&&state.callRole==='callee'){try{if(Number.isFinite(state.missedCallCount))state.missedCallCount+=1;updateBadges();}catch(e){}}
 else if(id&&['declined','ended','failed'].includes(result)){try{await supabase.rpc('transition_direct_call',{p_call_id:id,p_status:result==='declined'?'declined':result==='ended'?'ended':'failed'});}catch(e){endErr=e;}if(peer&&id)sendCallPushNotification('ended',id);}
 hideIncomingCallDialog();
 stopCallMedia();
 try{await state.__camReleasePromise;}catch{}
 state.callState=result;
 try{await renderCalls();}catch{}
 if(closeImmediately){
  state.callState='idle';state.callId=null;state.callPeerId=null;state.callRole=null;
  hideCallPanel();
  try{const _now=Date.now(); if(!window.__lastRating || _now-window.__lastRating>4000){window.__lastRating=_now; const _dur=state.callStartedAt?Math.round((Date.now()-state.callStartedAt)/1000):0; const _q=state.callQualityTier||'720p'; showCallRating('Call ended - '+_dur+'s','Quality: '+_q);}}catch(e){}
  try{nav('calls');}catch{}
  return;
 }
 showCallPanel(message,'');
 setTimeout(()=>{
  if(state.callState===result){state.callState='idle';state.callId=null;state.callPeerId=null;state.callRole=null;hideCallPanel();try{if(window.__pendingSignOutDuringCall){window.__pendingSignOutDuringCall=false;try{const dd=$('#auth-dialog');if(dd&&!dd.open)dd.showModal();}catch(e){}}}catch(e){}
  try{const _now=Date.now(); if(!window.__lastRating || _now-window.__lastRating>4000){window.__lastRating=_now; const _dur=state.callStartedAt?Math.round((Date.now()-state.callStartedAt)/1000):0; const _q=state.callQualityTier||'720p'; showCallRating('Call ended - '+_dur+'s','Quality: '+_q);}}catch(e){}try{nav('calls');}catch{}}
 },2500);
}
async function renderCalls(){
 const host=$('#call-history-list');if(!host)return;if(!live||!state.user){host.innerHTML='<div class="empty-state"><strong>Sign in for call history</strong></div>';const nl=$('#new-call-list');if(nl)nl.innerHTML='';return;}
 await fetchDirectMessages();
 const {data,error}=await supabase.from('direct_calls').select('id,caller_id,recipient_id,status,created_at,updated_at').order('created_at',{ascending:false}).limit(50);
 if(error){host.innerHTML='<div class="empty-state"><strong>Call history is unavailable</strong></div>';return;}
 state.callRows=data||[];const ids=[...new Set(state.callRows.map(r=>r.caller_id===state.user.id?r.recipient_id:r.caller_id).filter(Boolean).filter(id=>!state.profiles.has(id)))];if(ids.length){const res=await supabase.from('profiles').select('id,display_name,username,avatar_path').in('id',ids);(res.data||[]).forEach(p=>state.profiles.set(p.id,p));}
 syncCallChannels();
 const peerMap=new Map();
 for(const row of state.dmRows){const peer=directPeer(row);if(peer&&peer!==state.user.id&&!state.blocked.has(peer)&&!state.blockedBy.has(peer)&&!peerMap.has(peer))peerMap.set(peer,{p:profileOf(peer),last:row.created_at||''});}
 for(const id of state.following){if(state.blocked.has(id)||state.blockedBy.has(id)||peerMap.has(id))continue;peerMap.set(id,{p:profileOf(id),last:''});}
 const missing=[...peerMap.keys()].filter(id=>!state.profiles.has(id));
 if(missing.length){const res=await supabase.from('profiles').select('id,display_name,username,avatar_path').in('id',missing);(res.data||[]).forEach(p=>state.profiles.set(p.id,p));}
 const newCallHost=$('#new-call-list');
 if(newCallHost){
  if(!peerMap.size){newCallHost.innerHTML='<div class="empty-state"><strong>No one to call yet</strong></div>';}
  else{newCallHost.innerHTML=[...peerMap.entries()].sort((x,y)=>String(y[1].last||'').localeCompare(String(x[1].last||''))).slice(0,20).map(([peer,info])=>{const p=(info.p&&info.p.id===peer)?info.p:profileOf(peer);const name=p.display_name||p.username||'Member';return `<div class="new-call-item"><span class="call-history-avatar">${avatarMarkup(p)}</span><div class="call-history-copy"><strong>${escapeHtml(name)}</strong><span class="call-handle">@${escapeHtml(p.username||'member')}</span></div><button type="button" class="call-icon-btn call-icon-call" data-action="call-peer" data-id="${escapeHtml(peer)}" aria-label="Call ${escapeHtml(name)}" title="Call"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.5 9 3c.6-.1 1.2.2 1.4.8l1.2 3c.2.5 0 1.1-.4 1.5l-1.5 1.2a14.6 14.6 0 0 0 5.8 5.8l1.2-1.5c.4-.4 1-.6 1.5-.4l3 1.2c.6.2.9.8.8 1.4l-.5 2.4c-.1.7-.8 1.2-1.5 1.2C10.6 19.6 4.4 13.4 4.4 5c0-.7.5-1.4 1.2-1.5Z"/></svg></button><button type="button" class="call-icon-btn call-icon-msg" data-action="open-message" data-id="${escapeHtml(peer)}" aria-label="Message ${escapeHtml(name)}" title="Message"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-9.5A7.5 7.5 0 0 1 10.5 4h2A7.5 7.5 0 0 1 20 11.5Z"/><path d="M8 10h8M8 14h5"/></svg></button></div>`;}).join('');}
 }
 if(!state.callRows.length){host.innerHTML='<div class="empty-state"><strong>No calls yet</strong></div>';return;}
 renderFavoritesHost(); const rowsFiltered=(callFilterMode==='missed'?state.callRows.filter(r=>r.status==='missed'):state.callRows); if(!rowsFiltered.length){host.innerHTML='<div class="empty-state"><strong>No '+(callFilterMode==='missed'?'missed ':'')+'calls</strong></div>';return;} host.innerHTML=rowsFiltered.map(row=>{const outgoing=row.caller_id===state.user.id,peer=outgoing?row.recipient_id:row.caller_id,p=profileOf(peer),label=row.status==='missed'?(outgoing?'No answer':'Missed call'):row.status==='declined'?'Declined':row.status==='ended'?'Audio call':row.status==='accepted'?'Answered call':row.status==='failed'?'Call failed':'Ringing',cls=row.status==='failed'?'failed':row.status==='missed'?'missed':row.status==='ended'||row.status==='accepted'?'answered':row.status==='declined'?'declined':'ringing',name=p.display_name||p.username||'Member';return `<div class="call-history-item ${cls}"><span class="call-history-avatar">${avatarMarkup(p)}</span><div class="call-history-copy"><strong>${escapeHtml(name)}</strong><span class="call-status-line">${escapeHtml(label)} · ${outgoing?'Outgoing':'Incoming'}</span><span class="call-time">${escapeHtml(stamp(row.created_at))}</span></div><button type="button" class="call-icon-btn call-icon-call" data-action="call-peer" data-id="${escapeHtml(peer)}" aria-label="Call ${escapeHtml(name)}" title="Call"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.5 9 3c.6-.1 1.2.2 1.4.8l1.2 3c.2.5 0 1.1-.4 1.5l-1.5 1.2a14.6 14.6 0 0 0 5.8 5.8l1.2-1.5c.4-.4 1-.6 1.5-.4l3 1.2c.6.2.9.8.8 1.4l-.5 2.4c-.1.7-.8 1.2-1.5 1.2C10.6 19.6 4.4 13.4 4.4 5c0-.7.5-1.4 1.2-1.5Z"/></svg></button><button type="button" class="call-icon-btn call-icon-msg" data-action="open-message" data-id="${escapeHtml(peer)}" aria-label="Message ${escapeHtml(name)}" title="Message"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-9.5A7.5 7.5 0 0 1 10.5 4h2A7.5 7.5 0 0 1 20 11.5Z"/><path d="M8 10h8M8 14h5"/></svg></button></div>`;}).join('');
}
async function refreshConversationNow(){if(state.dmRenderBusy){state.dmRenderQueued=true;return;}await renderMessages({refresh:true});}
function paintConversationShell(peerId){
 const heading=$('#message-thread-heading'),form=$('#message-form'),list=$('#message-list'),layout=$('.messages-layout');
 if(!peerId){layout?.classList.remove('has-active-thread');document.body.classList.remove('chat-thread-open');if(heading)heading.innerHTML='<div class="thread-empty"><strong>Your messages</strong><span>Choose a chat to start.</span></div>';if(list){list.dataset.peerId='';list.innerHTML='<div class="empty-state"><strong>Select a conversation</strong></div>';}if(form)form.hidden=true;return;}
 if(!signed()||!live||state.blocked.has(peerId)||state.blockedBy.has(peerId)){layout?.classList.remove('has-active-thread');document.body.classList.remove('chat-thread-open');if(heading)heading.innerHTML='<div class="thread-empty"><strong>Messaging unavailable</strong></div>';if(list)list.innerHTML='';if(form)form.hidden=true;return;}
 layout?.classList.add('has-active-thread');document.body.classList.add('chat-thread-open');
 const peer=profileOf(peerId),name=peer.display_name||peer.username||'Member';
 heading.innerHTML=`<button class="thread-back" type="button" data-action="messages-back" aria-label="Back to chats" title="Back to chats">‹</button><div class="thread-identity">${avatarMarkup(peer)}<i class="peer-status-dot" aria-hidden="true"></i><div class="thread-person"><button type="button" class="profile-name-link thread-profile-link" data-action="open-profile" data-id="${escapeHtml(peer.id)}">${escapeHtml(name)}</button><span class="author-handle">@${escapeHtml(peer.username||'member')}</span><span id="peer-status" class="peer-status">${state.dmPresenceOnline?'Online':state.peerLastSeen?`Last seen ${relativeTime(new Date(state.peerLastSeen))}`:'Status unavailable'}</span><span id="typing-indicator" class="thread-typing" hidden></span></div></div><button type="button" class="start-call-button" data-action="start-audio-call" aria-label="Start audio call" title="Start audio call"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6.6 3.5 9 3c.6-.1 1.2.2 1.4.8l1.2 3c.2.5 0 1.1-.4 1.5l-1.5 1.2a14.6 14.6 0 0 0 5.8 5.8l1.2-1.5c.4-.4 1-.6 1.5-.4l3 1.2c.6.2.9.8.8 1.4l-.5 2.4c-.1.7-.8 1.2-1.5 1.2C10.6 19.6 4.4 13.4 4.4 5c0-.7.5-1.4 1.2-1.5Z"/></svg></button><button type="button" class="thread-drawer-btn" id="chat-drawer-open" aria-label="Chat options" title="Chat options"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button> /* v79 drawer replaces inline menu */`;
 if(list.dataset.peerId!==peerId){list.dataset.peerId=peerId;list.innerHTML='<div class="empty-state" role="status">Loading conversation…</div>';}
 form.hidden=false;requestAnimationFrame(syncMessageLayoutHeight);
}
async function renderMessages({refresh=false}={}){
 try{ const _l=document.querySelector('.messages-layout'); const _w=localStorage.getItem('ethiogram_wallpaper_'+(state.user?state.user.id:'guest'))||''; if(_l&&_w) _l.classList.add(_w); const _f=localStorage.getItem('ethiogram_chatfont_'+(state.user?state.user.id:'guest')); const _ml=document.getElementById('message-list'); if(_ml&&_f){_ml.style.fontSize=_f+'px'; _ml.dataset.font=_f;} }catch(e){}
 try{ const _peer=state.dmPeerId; if(_peer&&isChatLocked(_peer)){ const _host=document.getElementById('message-list'); if(_host){ _host.innerHTML='<div class="empty-state chat-locked"><strong>Chat locked</strong><p class="muted small">This chat is locked with a PIN on this phone.</p><button type="button" class="button button-primary" data-action="chat-lock">Unlock with PIN</button></div>'; return; } } }catch(e){}
 if(!$('#message-list'))return;const renderToken=++state.dmRenderToken,peerAtStart=state.dmPeerId;
 paintConversationShell(peerAtStart);
 if(state.dmRenderBusy){state.dmRenderQueued=true;return;}state.dmRenderBusy=true;
 const list=$('#message-list'),oldScroll=peerAtStart?state.dmScrollByPeer.get(peerAtStart):null,wasAtBottom=oldScroll?.nearBottom??(!refresh);
 try{
  await fetchDirectMessages();
  if(renderToken!==state.dmRenderToken||state.screen!=='messages')return;
  if(state.dmPeerId&&signed()&&!state.blocked.has(state.dmPeerId)&&!state.blockedBy.has(state.dmPeerId)){
   await markPeerMessagesRead(state.dmPeerId);if(renderToken!==state.dmRenderToken||state.screen!=='messages')return;const read=await supabase.rpc('get_direct_message_peer_read_at',{p_peer_id:state.dmPeerId});if(renderToken!==state.dmRenderToken||state.screen!=='messages')return;state.peerReadAt=read.error?null:read.data||null;
  }
  renderInbox();syncCallChannels();
  const heading=$('#message-thread-heading'),form=$('#message-form'),layout=$('.messages-layout');
  if((state.voicePeerId&&state.dmPeerId&&state.voicePeerId!==state.dmPeerId)||!state.dmPeerId||!signed()||state.blocked.has(state.dmPeerId)||state.blockedBy.has(state.dmPeerId))discardVoiceRecording();
  layout?.classList.toggle('has-active-thread',Boolean(state.dmPeerId));document.body.classList.toggle('chat-thread-open',Boolean(state.dmPeerId)&&state.screen==='messages');
  if(!signed()){stopConversationLive(false);heading.innerHTML='<div class="thread-empty"><strong>Sign in to message</strong><span>Private messaging is for signed-in members.</span></div>';list.innerHTML='';form.hidden=true;return;}
  if(!live){heading.innerHTML='<div class="thread-empty"><strong>Connect to use messages</strong><span>This preview does not send or store messages online.</span></div>';list.innerHTML='';form.hidden=true;return;}
  if(!state.dmPeerId){stopConversationLive(false);heading.innerHTML='<div class="thread-empty"><strong>Your messages</strong><span>Choose a chat to start.</span></div>';list.innerHTML='<div class="empty-state"><strong>Select a conversation</strong></div>';form.hidden=true;return;}
  if(state.blocked.has(state.dmPeerId)||state.blockedBy.has(state.dmPeerId)){stopConversationLive(true);heading.innerHTML='<button class="thread-back" type="button" data-action="messages-back" aria-label="Back to chats">‹</button><div class="thread-empty"><strong>Messaging unavailable</strong><span>A block in either direction stops messages.</span></div>';list.innerHTML='<div class="empty-state">Messaging is unavailable for this account.</div>';form.hidden=true;return;}
  const peer=profileOf(state.dmPeerId),peerName=peer.display_name||peer.username||'Member';
  heading.innerHTML=`<button class="thread-back" type="button" data-action="messages-back" aria-label="Back to chats" title="Back to chats">‹</button><div class="thread-identity">${avatarMarkup(peer)}<i class="peer-status-dot" aria-hidden="true"></i><div class="thread-person"><button type="button" class="profile-name-link thread-profile-link" data-action="open-profile" data-id="${escapeHtml(peer.id)}">${escapeHtml(peerName)}</button><span class="author-handle">@${escapeHtml(peer.username||'member')}</span><span id="peer-status" class="peer-status">${state.dmPresenceOnline?'Online':state.peerLastSeen?`Last seen ${relativeTime(new Date(state.peerLastSeen))}`:'Status unavailable'}</span><span id="typing-indicator" class="thread-typing" hidden></span></div></div><button type="button" class="start-call-button" data-action="start-audio-call" aria-label="Start audio call" title="Start audio call"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6.6 3.5 9 3c.6-.1 1.2.2 1.4.8l1.2 3c.2.5 0 1.1-.4 1.5l-1.5 1.2a14.6 14.6 0 0 0 5.8 5.8l1.2-1.5c.4-.4 1-.6 1.5-.4l3 1.2c.6.2.9.8.8 1.4l-.5 2.4c-.1.7-.8 1.2-1.5 1.2C10.6 19.6 4.4 13.4 4.4 5c0-.7.5-1.4 1.2-1.5Z"/></svg></button><button type="button" class="thread-drawer-btn" id="chat-drawer-open" aria-label="Chat options" title="Chat options"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button> /* v79 drawer replaces inline menu */`;
  const rows=state.dmRows.filter(r=>(r.sender_id===state.user.id&&r.recipient_id===state.dmPeerId)||(r.sender_id===state.dmPeerId&&r.recipient_id===state.user.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  list.dataset.peerId=state.dmPeerId;list.innerHTML=rows.length?rows.map((r,i)=>{const unread=isMessageUnread(r,state.dmPeerId);const next=rows[i+1];const lastOfRun=!next||next.sender_id!==r.sender_id;const seen=lastOfRun&&r.sender_id===state.user.id&&state.peerReadAt&&new Date(state.peerReadAt)>=new Date(r.created_at);const receipt=seen?'<span class="message-receipt">Seen</span>':'';const timeHtml=lastOfRun?`<time>${escapeHtml(stamp(r.created_at))}</time>`:'';const grp=!lastOfRun?' tail-group':'';return isVoiceMessage(r.body)?`<div class="message-bubble voice-bubble ${r.sender_id===state.user.id?'mine':'theirs'}${grp} ${unread?'unread':''}" data-mid="${escapeHtml(r.id)}"><div class="wave" aria-hidden="true">${'<i></i>'.repeat(12)}</div><audio controls preload="none" data-voice-path="${escapeHtml(voicePath(r.body))}" aria-label="Private voice message"></audio>${timeHtml}${receipt}</div>`:`<div class="message-bubble ${r.sender_id===state.user.id?'mine':'theirs'}${grp} ${unread?'unread':''}"><p>${escapeHtml(r.body)}</p>${timeHtml}${receipt}</div>`;}).join(''):'<div class="empty-state"><strong>No messages yet</strong></div>';
  form.hidden=false;await hydrateVoicePlayers(list);
  if(state.dmPeerId!==peerAtStart)startConversationLive(state.dmPeerId);else if(!state.dmChannel)startConversationLive(state.dmPeerId);
  requestAnimationFrame(()=>{if(renderToken!==state.dmRenderToken||state.screen!=='messages')return;const saved=state.dmScrollByPeer.get(state.dmPeerId);if(!refresh||!saved||saved.nearBottom){list.scrollTop=list.scrollHeight;}else list.scrollTop=Math.min(saved.top,Math.max(0,list.scrollHeight-list.clientHeight));rememberMessageScroll();syncMessageLayoutHeight();});
 }finally{state.dmRenderBusy=false;if(state.dmRenderQueued){state.dmRenderQueued=false;if(state.screen==='messages')queueMicrotask(()=>renderMessages({refresh:true}));}}
}
function goMessagesBack(){
 if(state.commentsPanelOpen){closeCommentsPanel();return;}
 if(callIsActive())endVoiceCall('ended','Call ended because you left the chat.',true);
 if(history.state?.ethiogramAppRoute&&history.state.dmPeerId){history.back();return;}
 if(state.dmPeerId){stopConversationLive(true);state.dmPeerId=null;pushRouteSnapshot();renderMessages();return;}
 if(history.state?.ethiogramAppRoute){history.back();return;}
 nav(state.messagesReturnScreen||'feed');
}
async function openDirectMessage(peerId){if(!guard())return;if(peerId===state.user.id||state.blocked.has(peerId)||state.blockedBy.has(peerId)){notice('Messaging is unavailable for this account.','error');return;}if(state.screen!=='messages'){state.dmPeerId=null;nav('messages');}else if(state.dmPeerId&&state.dmPeerId!==peerId)stopConversationLive(true);state.dmPeerId=peerId;pushRouteSnapshot();renderMessages();}
function isVoiceMessage(body){return typeof body==='string'&&body.startsWith('voice:');}
function voicePath(body){return isVoiceMessage(body)?body.slice(6):'';}
function setVoiceStatus(text,kind=''){const el=$('#voice-status');if(el){el.textContent=text;el.className=`voice-status ${kind}`;}}
function voiceExt(mime){const base=String(mime||'').split(';')[0].trim().toLowerCase();return VOICE_MIME_EXT[base]?{mime:base,ext:VOICE_MIME_EXT[base]}:null;}
function clearVoicePreview(){if(state.voicePreviewUrl){URL.revokeObjectURL(state.voicePreviewUrl);state.voicePreviewUrl=null;}state.voiceBlob=null;$('#voice-preview').hidden=true;$('#voice-preview-audio').removeAttribute('src');$('#voice-preview-audio').load();$('#send-voice').disabled=true;}
function discardVoiceRecording(){if(state.__nativeRecording){try{window.EthiogramVoice?.cancelNativeRecording?.();}catch{}state.__nativeRecording=false;} if(state.voiceRecorder?.state==='recording'){state.voiceDiscarding=true;state.voiceRecorder.stop();}clearTimeout(state.voiceTimer);state.voiceRecorder=null;state.voiceChunks=[];state.voicePeerId=null;state.voiceUserId=null;$('#record-voice')?.classList.remove('is-recording');$('#record-voice')?.setAttribute('aria-label','Record voice message');$('#record-voice')?.setAttribute('title','Record voice message');if(state.voiceStream){state.voiceStream.getTracks().forEach(t=>t.stop());state.voiceStream=null;}clearVoicePreview();setVoiceStatus('');}
function nativeVoiceAvailable(){try{if(state.__nativeDisabled)return false;return !!(window.EthiogramVoice&&window.EthiogramVoice.startNativeRecording&&window.EthiogramVoice.stopNativeRecording);}catch{return false;}}
async function toggleNativeVoiceRecording(){
 if(state.voiceRecorder?.state==='recording'){state.voiceRecorder.stop();return;}
 if(state.__nativeRecording){ 
  try{const b64=window.EthiogramVoice.stopNativeRecording();state.__nativeRecording=false;if(!b64){setVoiceStatus('Native recording stopped with no audio. Try again.','error');return;}const bin=atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);state.voiceBlob=new Blob([bytes],{type:'audio/mp4'});state.voiceChunks=[];if(state.voiceBlob.size>VOICE_MAX){clearVoicePreview();setVoiceStatus('Recording is over the 10 MB limit. Try a shorter one.','error');return;}state.voicePreviewUrl=URL.createObjectURL(state.voiceBlob);$('#voice-preview-audio').src=state.voicePreviewUrl;$('#voice-preview').hidden=false;$('#send-voice').disabled=false;setVoiceStatus('Recording ready to preview and send (native recorder).');const button=$('#record-voice');button.classList.remove('is-recording');button.setAttribute('aria-label','Record another voice message');button.title='Record another voice message';}catch(e){state.__nativeRecording=false;setVoiceStatus('Could not finish native recording: '+(e&&e.message?e.message:e),'error');}return;}
 clearVoicePreview();state.voiceChunks=[];state.voicePeerId=state.dmPeerId;state.voiceUserId=state.user.id;setVoiceStatus('Starting microphone…');
 try{const r=window.EthiogramVoice.startNativeRecording();const startedAt=Date.now();let ok=(r==='started');while(!ok&&Date.now()-startedAt<15000){await new Promise(res=>setTimeout(res,400));let st='';try{st=window.EthiogramVoice.nativeRecordingState();}catch{}if(st==='recording')ok=true;if(st==='error')break;}if(!ok){let err='';try{err=window.EthiogramVoice.getNativeMicError()||'';}catch{}state.__nativeDisabled=true;setVoiceStatus('Native recorder unavailable.'+(err?' '+err:'')+' Trying web recorder\u2026','error');try{setTimeout(()=>{try{toggleVoiceRecording();}catch(e){}},350);}catch(e){}return;}state.__nativeRecording=true;const button=$('#record-voice');button.setAttribute('aria-label','Stop recording');button.title='Stop recording';button.classList.add('is-recording');setVoiceStatus('Recording (native)… tap the microphone again to stop.');state.voiceTimer=setTimeout(()=>{if(state.__nativeRecording)toggleNativeVoiceRecording();},VOICE_MAX_SECONDS*1000);}catch(e){state.__nativeDisabled=true;setVoiceStatus('Native recorder failed: '+(e&&e.message?e.message:e)+' Trying web recorder\u2026','error');try{setTimeout(()=>{try{toggleVoiceRecording();}catch(_e){}},350);}catch(_e){}}
}
async function toggleVoiceRecording(){
 if(state.voiceRecorder?.state==='recording'){state.voiceRecorder.stop();return;}
 if(state.voiceDiscarding){setVoiceStatus('Stopping recording…');return;}
 if(nativeVoiceAvailable()){toggleNativeVoiceRecording();return;}
 if(!guard()||!live||!state.dmPeerId)return;
 if(state.blocked.has(state.dmPeerId)||state.blockedBy.has(state.dmPeerId)){notice('Messaging is unavailable while either account has blocked the other.','error');return;}
 if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){setVoiceStatus('Voice recording isn’t supported in this browser.','error');return;}
 try{
  clearVoicePreview();state.voiceChunks=[];state.voiceDiscarding=false;state.voicePeerId=state.dmPeerId;state.voiceUserId=state.user.id;
  state.voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(state.voicePeerId!==state.dmPeerId||state.voiceUserId!==state.user?.id){state.voiceStream.getTracks().forEach(t=>t.stop());state.voiceStream=null;discardVoiceRecording();return;}
  const candidates=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'];
  const mimeType=candidates.find(type=>MediaRecorder.isTypeSupported?.(type));
  state.voiceRecorder=mimeType?new MediaRecorder(state.voiceStream,{mimeType}):new MediaRecorder(state.voiceStream);
  state.voiceRecorder.ondataavailable=e=>{if(e.data?.size)state.voiceChunks.push(e.data);};
  state.voiceRecorder.onstop=()=>{
   if(state.voiceDiscarding){state.voiceDiscarding=false;return;}
   if(state.voicePeerId!==state.dmPeerId||state.voiceUserId!==state.user?.id){discardVoiceRecording();return;}
   clearTimeout(state.voiceTimer);if(state.voiceStream){state.voiceStream.getTracks().forEach(t=>t.stop());state.voiceStream=null;}
   const type=state.voiceRecorder?.mimeType||state.voiceChunks[0]?.type||'audio/webm';
   state.voiceBlob=new Blob(state.voiceChunks,{type});state.voiceChunks=[];
   const format=voiceExt(type);
   if(!format){clearVoicePreview();setVoiceStatus('This recording format can’t be sent here.','error');return;}
   if(state.voiceBlob.size>VOICE_MAX){clearVoicePreview();setVoiceStatus('Recording is over the 10 MB limit. Try a shorter one.','error');return;}
   state.voicePreviewUrl=URL.createObjectURL(state.voiceBlob);$('#voice-preview-audio').src=state.voicePreviewUrl;$('#voice-preview').hidden=false;$('#send-voice').disabled=false;setVoiceStatus('Recording ready to preview and send.');
   const button=$('#record-voice');button.classList.remove('is-recording');button.setAttribute('aria-label','Record another voice message');button.title='Record another voice message';
  };
  state.voiceRecorder.start();
  const button=$('#record-voice');button.setAttribute('aria-label','Stop recording');button.title='Stop recording';button.classList.add('is-recording');
  setVoiceStatus('Recording… tap the microphone again to stop.');
  state.voiceTimer=setTimeout(()=>{if(state.voiceRecorder?.state==='recording')state.voiceRecorder.stop();},VOICE_MAX_SECONDS*1000);
 }catch(error){if(state.voiceStream){state.voiceStream.getTracks().forEach(t=>t.stop());state.voiceStream=null;}setVoiceStatus(error?.name==='NotAllowedError'?'Allow microphone access to record a voice message. ('+error.name+')':(error?.name==='NotReadableError'?'Microphone is busy or blocked by the system. Close other mic apps and try again. (NotReadableError)':'Couldn’t start recording ('+(error?.name||'Error')+'). Check microphone access in Android Settings.'),'error');}
}
async function sendVoiceMessage(){
 if(!guard()||!live||!state.dmPeerId||!state.voiceBlob)return;
 if(state.voicePeerId!==state.dmPeerId||state.voiceUserId!==state.user?.id){discardVoiceRecording();setVoiceStatus('Recording discarded because this conversation changed.','error');return;}
 if(state.blocked.has(state.dmPeerId)||state.blockedBy.has(state.dmPeerId)){notice('Messaging is unavailable while either account has blocked the other.','error');return;}
 const format=voiceExt(state.voiceBlob.type);if(!format){setVoiceStatus('Unsupported recording format.','error');return;}
 const send=$('#send-voice'),record=$('#record-voice');send.disabled=true;record.disabled=true;setVoiceStatus('Sending private voice message…');
 const path=`${state.user.id}/${uid()}.${format.ext}`;
 try{
  const {error:uploadError}=await supabase.storage.from(VOICE_BUCKET).upload(path,state.voiceBlob,{contentType:format.mime,upsert:false,cacheControl:'3600'});
  if(uploadError)throw uploadError;
  const {error:insertError}=await supabase.from('direct_messages').insert({sender_id:state.user.id,recipient_id:state.dmPeerId,body:`voice:${path}`});
  if(insertError){await supabase.storage.from(VOICE_BUCKET).remove([path]);throw insertError;}
  discardVoiceRecording();record.classList.remove('is-recording');record.setAttribute('aria-label','Record voice message');record.title='Record voice message';$('#message-text').value='';await renderMessages();notice('Private voice message sent.','success');
 }catch(error){send.disabled=false;record.disabled=false;setVoiceStatus(error?.message||'Couldn’t send this voice message.','error');}
}
async function hydrateVoicePlayers(host){
 const players=[...host.querySelectorAll('audio[data-voice-path]')];
 await Promise.all(players.map(async player=>{
  const path=player.dataset.voicePath;if(!path)return;
  if(state.voiceObjectUrls.has(path)){player.src=state.voiceObjectUrls.get(path);return;}
  const {data,error}=await supabase.storage.from(VOICE_BUCKET).download(path);
  if(error){player.setAttribute('aria-label','Voice message unavailable');player.title='This private audio could not be loaded.';return;}
  player.preload='auto';player.controls=true; const url=URL.createObjectURL(data);state.voiceObjectUrls.set(path,url);player.src=url;try{player.load();}catch(e){}
 }));
}
async function sendDirectMessage(e){e.preventDefault();if(!guard()||!live||!state.dmPeerId)return;const body=$('#message-text').value.trim();if(!body)return;if(state.blocked.has(state.dmPeerId)||state.blockedBy.has(state.dmPeerId)){notice('Messaging is unavailable while either account has blocked the other.','error');return;}const {error}=await supabase.from('direct_messages').insert({sender_id:state.user.id,recipient_id:state.dmPeerId,body});if(error){notice(error.message,'error');return;}$('#message-text').value='';await renderMessages();}


/* ===== Ethiogram Stories v64 — delete icon (top-right, armed double-tap, no confirm), reactions (heart + emoji + double-tap burst), reply end-to-end (direct insert + quoted story), comments bottom-sheet panel + Android back, composer polish ===== */
const STORY_TTL_MS = 24*60*60*1000;
const STORY_PHOTO_MS = 5000;
let storyCache = []; // normalized {id,authorId,authorName,media,mediaUrl,kind,createdAt,expiresAt}
let storySeen = new Set();
let storyLoading = false;
let storyLastFetch = 0;
let storyQueue = [], storyIndex = 0, storyRAF = 0, storyStartTs = 0, storyPaused = false, storyPausedAt = 0, storyDurationMs = STORY_PHOTO_MS, storyMuted = true, storyAuthors = [];
let storyDeleteArmed = false, storyDeleteArmTimer = 0, storyTapTimer = 0, storyLastTapAt = 0, storyReactionCounts = new Map(), storyMyReactions = new Map(), __storyDeleteBusy = false, storyReactionsServer = true;
state.commentsPanelPostId = null; state.commentsPanelParentId = null; state.commentsPanelReplyName = ''; state.commentsPanelOpen = false;
function storyNow(){ return Date.now(); }
function storyLocal(){ try{ return JSON.parse(localStorage.getItem('ethiogram_stories_v1')||'[]'); }catch(e){ return []; } }
function storySaveLocal(list){ try{ localStorage.setItem('ethiogram_stories_v1', JSON.stringify(list)); }catch(e){} }
function storyNorm(row){
  const created = row.created_at || row.createdAt || new Date().toISOString();
  const media = row.media_url || row.media || (row.media_path ? publicMediaUrl(row.media_path) : '');
  let expiresAt = row.expires_at || row.expiresAt || '';
  if(!expiresAt){ const c = new Date(created).getTime(); expiresAt = isFinite(c) ? new Date(c + STORY_TTL_MS).toISOString() : ''; }
  return { id: row.id, authorId: row.author_id || row.authorId, authorName: row.author_name || row.authorName || '', media, mediaPath: row.media_path || '', kind: row.kind || 'image', createdAt: created, expiresAt };
}
async function storyFetch(){
  if(storyLoading) return;
  storyLoading = true;
  try{
    if(live && supabase){
      const { data, error } = await supabase.from('stories').select('*').order('created_at', { ascending:true }).limit(200);
      if(error) throw error;
      const __nowIso = new Date().toISOString();
      storyCache = (data||[]).map(storyNorm).filter(s=>s.media && s.authorId && (!s.expiresAt || s.expiresAt > __nowIso));
      if(state.user){
        const { data: views } = await supabase.from('story_views').select('story_id').eq('viewer_id', state.user.id).limit(500);
        storySeen = new Set((views||[]).map(v=>v.story_id));
      }
      // merge legacy local (this device only) so old story not lost
      for(const s of storyLocal()){
        if(s.media && !storyCache.some(x=>x.media===s.media)){
          storyCache.push(storyNorm({ id:s.id, author_id:s.authorId, author_name:s.authorName, media_url:s.media, media_path:'', kind:s.kind, created_at:s.createdAt }));
        }
      }
    } else {
      storyCache = storyLocal().map(storyNorm).filter(s=>s.media);
    }
  }catch(e){
    console.warn('Stories fetch failed, using local', e?.message||e);
    storyCache = storyLocal().map(storyNorm).filter(s=>s.media);
  }
  storyLoading = false;
  storyLastFetch = Date.now();
  renderStories();
}
function storiesByAuthor(){
  const map = new Map();
  const now = storyNow();
  for(const s of storyCache){
    if(s.expiresAt && new Date(s.expiresAt).getTime() < now) continue;
    if(s.createdAt && (now - new Date(s.createdAt).getTime() > STORY_TTL_MS)) continue;
    if(!map.has(s.authorId)) map.set(s.authorId, []);
    map.get(s.authorId).push(s);
  }
  for(const arr of map.values()) arr.sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  return map;
}
function storyRingClass(authorId, list){
  if(!list || !list.length) return '';
  if(state.user && authorId===state.user.id) return 'has-story own-seen';
  const allSeen = list.every(s=>storySeen.has(s.id));
  return allSeen ? 'seen' : 'has-story';
}
function renderStories(){
  const host = $('#stories-row'); if(!host) return;
  const byAuthor = storiesByAuthor();
  const me = state.profile;
  const myId = state.user?.id || null;
  const myStories = myId ? (byAuthor.get(myId)||[]) : [];
  let people = [...state.profiles.values()].filter(p=>p.id!==myId && !state.blocked.has(p.id) && !state.blockedBy.has(p.id));
  const withStory = people.filter(p=>(byAuthor.get(p.id)||[]).length>0);
  // v77 owner 18:13: stories row shows ONLY own circle + users with an ACTIVE unexpired story.
  // Users without an active story (no entry in byAuthor, which only holds expires_at>now) must NOT appear.
  const withoutStory = [];
  withStory.sort((a,b)=>{
    const fa = state.following.has(a.id)?0:1, fb = state.following.has(b.id)?0:1;
    if(fa!==fb) return fa-fb;
    const la = new Date((byAuthor.get(a.id)||[]).slice(-1)[0]?.createdAt||0), lb = new Date((byAuthor.get(b.id)||[]).slice(-1)[0]?.createdAt||0);
    return lb-la;
  });
  people = [...withStory, ...withoutStory].slice(0, 30);
  const ownAvatar = me ? avatarMarkup(me) : '<div class="avatar avatar-image"><img src="icon-192.png" alt="Ethiogram"></div>';
  let html = '';
  if(storyLoading && !storyCache.length){
    html += '<div class="story-skeleton" aria-hidden="true"><span class="story-ring"><span class="story-skel"></span></span><span class="story-name">Loading</span></div>';
  }
  if(myId && myStories.length){
    html += `<button type="button" class="story-circle" data-action="story-open" data-id="${escapeHtml(myId)}" aria-label="View your story"><span class="story-ring ${storyRingClass(myId, myStories)}">${ownAvatar}<span class="story-plus" data-action="story-add" role="button" aria-label="Add to your story"><span class="story-plus-icon">+</span></span></span><span class="story-name">Your story</span></button>`;
  } else {
    html += `<button type="button" class="story-circle" data-action="story-add" aria-label="Add your story"><span class="story-ring ${storyRingClass(myId, myStories)}">${ownAvatar}<span class="story-plus" aria-hidden="true"><span class="story-plus-icon">+</span></span></span><span class="story-name">Add story</span></button>`;
  }
  for(const p of people){
    const list = byAuthor.get(p.id)||[];
    const has = list.length>0;
    const first = (p.display_name||p.username||'Member').trim() || 'Member'; // full name label (CSS truncates)
    html += `<button type="button" class="story-circle" data-action="story-open" data-id="${escapeHtml(p.id)}" aria-label="${has?('View '+escapeHtml(p.display_name||p.username||'member')+' story'):('No story from '+escapeHtml(p.display_name||p.username||'member'))}"><span class="story-ring ${storyRingClass(p.id, list)}">${avatarMarkup(p)}</span><span class="story-name" title="${escapeHtml(first)}">${escapeHtml(first)}</span></button>`;
  }
  if(!people.length && !myStories.length && !storyLoading){
    html += '<span class="muted small story-empty-hint">Stories from people you follow will appear here.</span>';
  }
  host.innerHTML = html;
  if(!storyLoading && (Date.now()-storyLastFetch>15000)) storyFetch();
}
function storyFlatten(fromAuthorId){
  const byAuthor = storiesByAuthor();
  const order = [];
  const myId = state.user?.id || null;
  if(myId && byAuthor.get(myId)?.length) order.push(myId);
  const people = [...state.profiles.values()].filter(p=>p.id!==myId && (byAuthor.get(p.id)||[]).length);
  people.sort((a,b)=>{
    const fa = state.following.has(a.id)?0:1, fb = state.following.has(b.id)?0:1;
    if(fa!==fb) return fa-fb;
    return new Date((byAuthor.get(b.id)||[]).slice(-1)[0]?.createdAt||0) - new Date((byAuthor.get(a.id)||[]).slice(-1)[0]?.createdAt||0);
  });
  for(const p of people) order.push(p.id);
  // include any authors not in profiles (edge)
  for(const [id] of byAuthor.entries()) if(!order.includes(id)) order.push(id);
  let start = order.indexOf(fromAuthorId);
  if(start < 0) start = 0;
  const rotated = [...order.slice(start), ...order.slice(0, start)];
  storyAuthors = rotated;
  const q = [];
  for(const aid of rotated) for(const s of (byAuthor.get(aid)||[])) q.push(s);
  return q;
}
function openStoryViewer(authorId){
  const byAuthor = storiesByAuthor();
  if(!(byAuthor.get(authorId)||[]).length){
    if(state.user && authorId===state.user.id) notice('No story yet — tap + to add your first one.');
    else notice('No story yet from this person.');
    return;
  }
  storyQueue = storyFlatten(authorId);
  if(!storyQueue.length) return;
  storyMuted = true;
  const dialog = $('#story-viewer'); if(!dialog) return;
  try{ if(!dialog.open) dialog.showModal(); }catch(e){ dialog.setAttribute('open',''); }
  showStoryAt(0);
}
function storySegments(){
  const host = $('#story-segments'); if(!host) return;
  host.innerHTML = storyQueue.map((s,i)=>`<span class="story-seg ${i<storyIndex?'done':(i===storyIndex?'active':'')}"><span class="story-seg-fill" style="width:${i<storyIndex?100:(i===storyIndex?0:0)}%"></span></span>`).join('');
}
function storyStopRAF(){ if(storyRAF){ cancelAnimationFrame(storyRAF); storyRAF = 0; } }
function storyTick(now){
  if(storyPaused){ storyRAF = requestAnimationFrame(storyTick); return; }
  const elapsed = now - storyStartTs;
  const pct = Math.min(100, (elapsed / storyDurationMs) * 100);
  const fill = document.querySelector('.story-seg.active .story-seg-fill');
  if(fill) fill.style.width = pct + '%';
  if(elapsed >= storyDurationMs){ showStoryAt(storyIndex+1); return; }
  storyRAF = requestAnimationFrame(storyTick);
}
function storyStartTimer(){
  storyStopRAF();
  storyStartTs = performance.now();
  storyPaused = false;
  storyRAF = requestAnimationFrame(storyTick);
}
function storyPause(ms){ if(storyPaused) return; storyPaused = true; storyPausedAt = performance.now(); const v = $('#story-media video'); if(v){ try{ v.pause(); }catch(e){} } }
function storyResume(){ if(!storyPaused) return; storyPaused = false; storyStartTs += (performance.now() - storyPausedAt); const v = $('#story-media video'); if(v){ try{ v.play(); }catch(e){} } }
function showStoryAt(i){
  clearTimeout(storyTapTimer); storyTapTimer = 0; storyLastTapAt = 0;
  if(i < 0) i = 0;
  if(i >= storyQueue.length){ closeStoryViewer(); return; }
  storyIndex = i;
  const s = storyQueue[i];
  const p = profileOf(s.authorId);
  const isOwn = state.user && s.authorId===state.user.id;
  $('#story-author').textContent = s.authorName || p.display_name || p.username || (isOwn?'You':'Member');
  $('#story-time').textContent = stamp(s.createdAt);
  const avatarHost = $('#story-avatar'); if(avatarHost) avatarHost.innerHTML = avatarMarkup(p);
  const host = $('#story-media');
  host.innerHTML = '';
  storyDurationMs = STORY_PHOTO_MS;
  if(s.kind==='video'){
    const v = document.createElement('video');
    v.src = s.media; v.muted = storyMuted; v.playsInline = true; v.setAttribute('playsinline',''); v.setAttribute('preload','auto');
    v.poster = s.media;v.addEventListener('loadedmetadata', ()=>{ if(v.duration && isFinite(v.duration)){if(v.duration>60){notice('Story videos must be 60 seconds or less.','error');}storyDurationMs = Math.min(30000, Math.max(2000, v.duration*1000));} });
    v.addEventListener('ended', ()=>showStoryAt(storyIndex+1));
    v.addEventListener('error', ()=>{ notice('Video could not load. Tap to continue.','error'); });
    host.appendChild(v);
    v.play().catch(()=>{});
  } else {
    const img = document.createElement('img');
    img.src = s.media; img.alt = 'Story by ' + (s.authorName||'member'); img.decoding = 'async';
    host.appendChild(img);
    // preload next
    const nxt = storyQueue[i+1];
    if(nxt && nxt.kind!=='video'){ const pre = new Image(); pre.src = nxt.media; }
  }
  storyDeleteArmed = false;
  try{ const _del = $('#story-delete'); if(_del){ _del.hidden = !isOwn; _del.dataset.id = s.id; _del.classList.remove('armed'); _del.setAttribute('aria-label','Delete story'); } }catch(e){}
  try{ storySyncBottomBar(s, isOwn); }catch(e){}
  $('#story-mute').hidden = s.kind!=='video';
  $('#story-mute').textContent = storyMuted ? '🔇' : '🔊';
  $('#story-mute').setAttribute('aria-label', storyMuted ? 'Unmute video' : 'Mute video');
  const menu = $('#story-menu-btn'); if(menu){ menu.hidden = isOwn; menu.dataset.id = s.authorId; }
  const reply = $('#story-reply'); if(reply){ reply.disabled = isOwn || !state.user; reply.placeholder = isOwn ? 'Your story' : ('Reply to ' + (s.authorName||p.display_name||'member') + '...'); }
  const viewsBtn = $('#story-views'); if(viewsBtn) viewsBtn.hidden = !isOwn;
  storySegments();
  storyStartTimer();
  // mark seen (fire and forget)
  if(state.user && !isOwn && !storySeen.has(s.id)){
    storySeen.add(s.id);
    if(live && supabase){ supabase.from('story_views').insert({ story_id:s.id, viewer_id:state.user.id }).then(()=>{}); }
    renderStories();
  }
  if(isOwn && live && supabase){
    supabase.from('story_views').select('id', { count:'exact', head:true }).eq('story_id', s.id).then(({count})=>{ const b=$('#story-views'); if(b) b.textContent = '👁 ' + (count||0); });
  }
}
function closeStoryViewer(){
  storyStopRAF(); clearTimeout(storyTapTimer); storyTapTimer = 0; storyLastTapAt = 0;
  const v = $('#story-media video'); if(v){ try{ v.pause(); v.removeAttribute('src'); v.load(); }catch(e){} }
  const dialog = $('#story-viewer');
  try{ if(dialog && dialog.open) dialog.close(); }catch(e){ if(dialog) dialog.removeAttribute('open'); }
  renderStories();
}
async function storyCompressImage(file){
  if(!file.type.startsWith('image/') || file.type==='image/gif') return file;
  try{
    const bmp = await createImageBitmap(file);
    const maxSide = 1080;
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if(scale >= 1 && file.size < 2*1024*1024) return file;
    const w = Math.round(bmp.width*scale), h = Math.round(bmp.height*scale);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(r=>c.toBlob(r, 'image/jpeg', 0.85));
    if(blob) return new File([blob], 'story.jpg', { type:'image/jpeg' });
  }catch(e){}
  return file;
}
async function handleStoryFile(){
  const input = $('#story-file'); if(!input || !input.files || !input.files[0]) return;
  const file0 = input.files[0];
  input.value = '';
  if(!guard()) return;
  const isVideo = file0.type.startsWith('video/');
  const isImage = file0.type.startsWith('image/');
  if(!isVideo && !isImage){ notice('Choose a photo or video for your story.','error'); return; }
  if(isVideo && file0.size > 50*1024*1024){ notice('Video is too large (max 50 MB).','error'); return; }
  if(isImage && file0.size > 20*1024*1024){ notice('Photo is too large (max 20 MB).','error'); return; }
  notice('Adding your story...');
  try{
    let file = file0;
    if(isImage) file = await storyCompressImage(file0);
    let mediaUrl = '', mediaPath = '';
    if(live && supabase){
      mediaPath = await uploadPublicMedia(file, 'post');
      mediaUrl = publicMediaUrl(mediaPath);
      const expiresAtIso = new Date(Date.now() + STORY_TTL_MS).toISOString();
      const { data, error } = await supabase.from('stories').insert({ author_id: state.user.id, author_name: state.profile?.display_name || state.profile?.username || 'You', media_path: mediaPath, media_url: mediaUrl, kind: isVideo?'video':'image', expires_at: expiresAtIso }).select().single();
      if(error) throw error;
      const uploaded = storyNorm(data);
      storyCache.push(uploaded);
      storyLastFetch = 0;
      await storyFetch();
      if(!storyCache.some(x=>x.id===uploaded.id && x.authorId===uploaded.authorId)){
        storyCache.push(uploaded);
        renderStories();
      }
    } else {
      const dataUrl = await new Promise((res, rej)=>{ const r = new FileReader(); r.onload = ()=>res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
      const list = storyLocal();
      const story = { id: uid(), authorId: state.user.id, authorName: state.profile?.display_name || 'You', media: dataUrl, kind: isVideo?'video':'image', createdAt: new Date().toISOString() };
      list.push(story); storySaveLocal(list);
      storyCache.push(storyNorm({ id: story.id, author_id: story.authorId, author_name: story.authorName, media_url: story.media, kind: story.kind, created_at: story.createdAt }));
    }
    renderStories();
    notice('Story added — it lasts 24 hours.', 'success');
    openStoryViewer(state.user.id);
  }catch(e){
    const denied = /permission|row.level|42501|policy|jwt|unauthorized|denied/i.test(e?.message||'');
    if(denied){
      try{
        const dataUrl = await new Promise((res, rej)=>{ const r = new FileReader(); r.onload = ()=>res(String(r.result)); r.onerror = rej; r.readAsDataURL(file0); });
        const list = storyLocal();
        const story = { id: uid(), authorId: state.user.id, authorName: state.profile?.display_name || 'You', media: dataUrl, kind: isVideo?'video':'image', createdAt: new Date().toISOString() };
        list.push(story); storySaveLocal(list);
        storyCache.push(storyNorm({ id: story.id, author_id: story.authorId, author_name: story.authorName, media_url: story.media, kind: story.kind, created_at: story.createdAt }));
        renderStories();
        notice('Saved on this device only — it could not be shared just now.');
        return;
      }catch(_){}
    }
    notice("Couldn't post your story. Please try again.", 'error');
  }
}
function storySyncDeleteBtn(){
  const b = $('#story-delete'); if(!b) return;
  b.classList.toggle('armed', storyDeleteArmed);
  b.setAttribute('aria-label', storyDeleteArmed ? 'Tap again to delete story' : 'Delete story');
  b.textContent = storyDeleteArmed ? 'Tap again' : '🗑';
}
function storySyncBottomBar(s, isOwn){
  const like = $('#story-like');
  const emojiRow = $('#story-emoji-row');
  const views = $('#story-views');
  const showReact = !isOwn && signed();
  if(like){ like.hidden = !showReact; if(showReact){ like.dataset.story = s ? s.id : ''; const mine = s && storyMyReactions.get(s.id); like.textContent = mine ? '♥' : '♡'; like.classList.toggle('reacted', Boolean(mine)); like.setAttribute('aria-pressed', String(Boolean(mine))); } }
  if(emojiRow) emojiRow.hidden = !showReact;
  if(views){ views.hidden = !isOwn; if(isOwn && s) storyFetchReactionCounts(s.id); }
}
function storyReactionLocalLoad(){ try{ return JSON.parse(localStorage.getItem('ethiogram_story_reactions_v1')||'{}'); }catch(e){ return {}; } }
function storyReactionLocalSave(storyId, reaction){ try{ const m = storyReactionLocalLoad(); m[storyId] = { reaction, user_id: state.user?.id, at: new Date().toISOString() }; localStorage.setItem('ethiogram_story_reactions_v1', JSON.stringify(m)); }catch(e){} }
function storyBurst(emoji){
  try{
    const host = $('#story-burst') || $('#story-media'); if(!host) return;
    for(let i=0;i<3;i++){
      const b = document.createElement('span');
      b.className = 'story-burst-emoji';
      b.textContent = emoji;
      b.style.left = (44 + Math.random()*12) + '%';
      b.style.animationDelay = (i*0.09) + 's';
      host.appendChild(b);
      setTimeout(()=>{ try{ b.remove(); }catch(e){} }, 1500);
    }
  }catch(e){}
}
async function storySendReaction(storyId, emoji){
  if(!storyId || !emoji || !state.user) return;
  const s = storyQueue.find(x=>x.id===storyId) || storyQueue[storyIndex];
  if(s && s.authorId===state.user.id) return;
  storyMyReactions.set(storyId, emoji);
  storyReactionLocalSave(storyId, emoji);
  storyBurst(emoji);
  try{ const cur = storyQueue[storyIndex]; if(cur) storySyncBottomBar(cur, cur.authorId===state.user.id); }catch(e){}
  if(live && supabase && storyReactionsServer){
    try{
      const { error } = await supabase.from('story_reactions').upsert({ story_id: storyId, user_id: state.user.id, reaction: emoji }, { onConflict: 'story_id,user_id' });
      if(error) throw error;
    }catch(e){
      const msg = String(e && e.message || '');
      if(/does not exist|relation|story_reactions|42P01|PGRST205/i.test(msg)){ storyReactionsServer = false; }
      console.warn('Story reaction saved locally (server unavailable):', msg);
    }
  }
}
async function storyFetchReactionCounts(storyId){
  if(!storyId) return;
  let total = 0, top = '', counts = {};
  if(live && supabase && storyReactionsServer){
    try{
      const { data, error } = await supabase.from('story_reactions').select('reaction').eq('story_id', storyId).limit(500);
      if(error) throw error;
      for(const r of (data||[])){ counts[r.reaction] = (counts[r.reaction]||0)+1; total++; }
      storyReactionCounts.set(storyId, { total, counts });
      top = Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0] || '';
    }catch(e){
      storyReactionsServer = false;
      counts = {}; total = 0;
      try{ const loc = storyReactionLocalLoad(); for(const v of Object.values(loc)){ counts[v.reaction] = (counts[v.reaction]||0)+1; total++; } }catch(_){}
      storyReactionCounts.set(storyId, { total, counts });
      top = Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0] || '';
    }
  }
  const views = $('#story-views');
  if(views){
    const cur = views.textContent || '👁 0';
    const eye = cur.split('·')[0].trim() || '👁 0';
    views.textContent = total ? (eye + ' · ' + (top||'❤️') + ' ' + total) : eye;
  }
}
async function storyReplySend(s, text){
  if(!s || !text || !state.user) return;
  if(s.authorId===state.user.id) return;
  if(state.blocked.has(s.authorId) || state.blockedBy.has(s.authorId)){ notice('Messaging is unavailable while either account has blocked the other.', 'error'); return; }
  const body = text + '  ·  ↩️ Re: story ' + (s.media ? s.media : 'photo');
  closeStoryViewer();
  openDirectMessage(s.authorId);
  if(live && supabase){
    try{
      const { error } = await supabase.from('direct_messages').insert({ sender_id: state.user.id, recipient_id: s.authorId, body });
      if(error) throw error;
      notice('Reply sent.', 'success');
      try{ await renderMessages(); }catch(e){}
      return;
    }catch(e){ console.warn('Story reply direct insert failed, prefilling composer', e?.message||e); }
  }
  for(let i=0;i<20;i++){
    const m = $('#message-text');
    if(m && m.offsetParent!==null){ m.value = body; m.focus(); break; }
    await new Promise(r=>setTimeout(r,150));
  }
}
async function storyDeleteCurrent(){
  const s = storyQueue[storyIndex]; if(!s) return;
  if(!storyDeleteArmed){
    storyDeleteArmed = true; storySyncDeleteBtn();
    notice('Tap Delete again to confirm.');
    clearTimeout(storyDeleteArmTimer);
    storyDeleteArmTimer = setTimeout(()=>{ storyDeleteArmed = false; storySyncDeleteBtn(); }, 3000);
    return;
  }
  if(__storyDeleteBusy) return; __storyDeleteBusy = true;
  clearTimeout(storyDeleteArmTimer); storyDeleteArmed = false; storySyncDeleteBtn();
  const deletedId = s.id;
  let errMsg = '';
  try{
    if(live && supabase){
      const { error } = await supabase.from('stories').delete().eq('id', s.id).eq('author_id', state.user.id);
      if(error) throw error;
      if(s.mediaPath) await removeOwnedMedia(s.mediaPath);
    } else {
      storySaveLocal(storyLocal().filter(x=>x.id!==s.id));
    }
  }catch(e){ errMsg = (e && e.message) || 'Could not delete story.'; }
  if(!errMsg){
    storyCache = storyCache.filter(x=>x.id!==deletedId);
    storyQueue = storyQueue.filter(x=>x.id!==deletedId);
    try{ storySaveLocal(storyLocal().filter(x=>x.id!==deletedId)); }catch(e){}
    renderStories();
    notice('Story deleted.', 'success');
    if(!storyQueue.length){ closeStoryViewer(); }
    else { showStoryAt(Math.min(storyIndex, storyQueue.length-1)); }
  } else {
    notice('Could not delete: ' + errMsg, 'error');
  }
  __storyDeleteBusy = false;
}
async function storyReportCurrent(){
  const s = storyQueue[storyIndex]; if(!s || !state.user) return;
  try{
    if(live && supabase){
      const { error } = await supabase.from('reports').insert({ reporter_id: state.user.id, target_type:'story', target_id:s.id, reason:'other', details:'Story report from viewer' });
      if(error) throw error;
      notice('Report sent for moderator review.', 'success');
    } else notice('Report sent.', 'success');
  }catch(e){ notice('Could not send report: ' + (e?.message||''), 'error'); }
}
async function storyShowViewers(){
  const s = storyQueue[storyIndex]; if(!s) return;
  const host = $('#story-viewers-list'); if(host) host.textContent = 'Loading viewers...';
  const sheet = $('#story-viewers-sheet');
  try{ if(sheet && !sheet.open) sheet.showModal(); }catch(e){ if(sheet) sheet.setAttribute('open',''); }
  try{
    if(!(live && supabase)) throw new Error('offline');
    const { data, error } = await supabase.from('story_views').select('viewer_id, viewed_at').eq('story_id', s.id).order('viewed_at', { ascending:false }).limit(100);
    if(error) throw error;
    if(!data?.length){ host.textContent = 'No views yet.'; return; }
    const ids = [...new Set(data.map(v=>v.viewer_id))];
    const { data: profs } = await supabase.from('profiles').select('id,display_name,username,avatar_path').in('id', ids);
    const byId = new Map((profs||[]).map(p=>[p.id,p]));
    host.innerHTML = data.map(v=>{ const p = byId.get(v.viewer_id); return `<div class="story-viewer-row">${avatarMarkup(p||{id:v.viewer_id})} <span>${escapeHtml(p?.display_name||p?.username||'Member')}</span> <time>${stamp(v.viewed_at)}</time></div>`; }).join('');
  }catch(e){
    host.textContent = 'Viewers are not available right now.';
  }
}

function composerSync(){
  const form = $('#compose-form'); if(!form) return;
  const ta = $('#post-text'); const media = $('#post-media')?.files?.length;
  const has = Boolean((ta && ta.value.trim()) || media);
  form.classList.toggle('composer-active', has || document.activeElement===ta);
  const btn = form.querySelector('.compose-submit');
  if(btn){ btn.disabled = !has; btn.classList.toggle('ready', has); }
}
function syncComposeAvatar(){
  const host = $('#compose-avatar'); if(!host) return;
  host.innerHTML = state.profile ? avatarMarkup(state.profile) : '<div class="avatar avatar-image"><img src="icon-192.png" alt="Ethiogram"></div>';
}
document.addEventListener('keydown', (e)=>{ if(e.key!=='Escape')return; if(state.commentsPanelOpen){closeCommentsPanel();return;} if(state.screen==='messages'){goMessagesBack();} });
function clearPostMedia(){const input=$('#post-media');input.value='';$('#post-media-preview').hidden=true;$('#post-preview-frame').replaceChildren();$('#post-media-label').setAttribute('aria-label','Add photo or video');$('#post-media-label').title='Add photo or video';$('#post-media-name').textContent='';if(state.postPreviewUrl){URL.revokeObjectURL(state.postPreviewUrl);state.postPreviewUrl=null;}}
function clearAvatarMedia(){const input=$('#profile-avatar-file');input.value='';$('#avatar-file-label').textContent='Choose profile photo';const box=$('#profile-avatar-preview');box.outerHTML=avatarMarkup(state.profile,true);$('#remove-avatar-photo').hidden=true;if(state.avatarPreviewUrl){URL.revokeObjectURL(state.avatarPreviewUrl);state.avatarPreviewUrl=null;}}
async function handleClick(e){const btn=e.target.closest('[data-action]');if(!btn)return;const {action,id}=btn.dataset;if(action==='admin-post'){openAdminPost(id);return;}if(action==='admin-profile'){openAdminUser(id);return;}if(action==='open-photo'){openPhotoViewer(btn.querySelector('img'),btn);return;}if(action==='open-profile'){if(btn.closest('#likers-dialog'))$('#likers-dialog').close();openPublicProfile(id);return;}if(action==='profile-back'){if(history.state?.ethiogramAppRoute&&history.state.screen==='member-profile')history.back();else nav(state.profileReturnScreen||'discover');return;}if(action==='edit-profile'){nav('edit-profile');return;}if(action==='profile-settings-back'){nav('profile');return;}if(action==='bottom-create'){ nav('feed');$('#post-text').focus();return;}if(action==='close-photo'){closePhotoViewer();return;}if(action==='message'){openDirectMessage(id);return;}if(action==='start-audio-call'){startVoiceCall();return;}if(action==='accept-call'){acceptVoiceCall();return;}if(action==='decline-call'){declineVoiceCall();return;}if(action==='toggle-call-mute'){toggleVoiceCallMute();return;}if(action==='toggle-call-speaker'){toggleVoiceCallSpeaker();return;}if(action==='toggle-call-video'){toggleCallVideo();return;}if(action==='switch-call-camera'){switchCallCamera();return;}if(action==='swap-call-view'){if(e.target&&e.target.tagName==='VIDEO'&&e.target.id==='voice-call-local-video'){swapCallView();return;}swapCallView();return;}if(action==='end-call'){endVoiceCall('ended','Call ended.',true,true);return;}if(action==='retry-call-connecting'){retryCallConnecting();return;}if(action==='call-more-open'){openCallMore();return;}if(action==='call-more-close'){closeCallMore();return;}if(action==='open-message'){await openDirectMessage(id);return;}if(action==='call-peer'){if(!id){notice('Could not start the call.','error');return;}if(callIsActive()||state.__callStarting){notice('A call is already in progress.','error');return;}try{openPrecall(id);}catch(e){startVoiceCall(id);}return;}if(action==='call-fav-toggle'){toggleFavorite(id);return;}if(action==='open-notification'){openNotification(id);return;}if(action==='messages-back'){goMessagesBack();return;}if(action==='open-settings'){closeMenu();nav(id);return;}if(action==='settings-back'){settingsBack();return;}if(action==='settings-edit-profile'){closeMenu();nav('edit-profile');return;}if(action==='settings-change-password'){settingsChangePassword();return;}if(action==='settings-logout'){try{$('#signout-button')?.click();}catch(e){}return;}if(action==='settings-report-problem'){nav('safety');notice('Use Safety & reports to report a post or account.','success');return;}if(action==='settings-contact-support'){nav('safety');notice('Support: use Safety & reports — your report reaches moderators.','success');return;}if(action==='settings-open-safety'){nav('safety');return;}if(action==='settings-download-data'){downloadMyData();return;}if(action==='settings-telegram-reconnect'){settingsTelegramReconnect();return;}if(action==='menu-stories-shortcut'){setTimeout(()=>{try{const r=$('#stories-row'); if(r) r.scrollIntoView({behavior:'smooth',block:'start'});}catch(e){}},120);return;}if(action==='report-account'){reportPost(id,'profile');return;}if(action==='remove-post-media'){clearPostMedia();return;}if(action==='remove-avatar-photo'){clearAvatarMedia();return;}if(action==='feed-hide'){hidePost(id);return;} if(action==='feed-snooze'){snoozeAuthor(id);return;} if(action==='feed-pin'){pinOwnPost(id);return;} if(action==='poll-vote'){castPollVote(id,parseInt(btn.dataset.idx,10)||0);return;} if(action==='seen-catchup'){markSeenCatchup();return;} if(action==='topic-follow'){toggleTopic(id);return;} if(action==='recent-search'){const _ri=document.getElementById('people-search');if(_ri)_ri.value=id;state.discoverQuery=id;renderDiscover();return;} if(action==='clear-recent'){saveList('recent',[]);renderRecent();return;} if(action==='like'){ haptic(12); try{ heartBurst(btn); }catch(e){} return toggleLike(id);}if(action==='follow')return toggleFollow(id);if(action==='block')return toggleBlock(id);if(action==='unblock')return toggleBlock(id);if(action==='delete-post')return deletePost(id);if(action==='delete-comment')return deleteComment(id);if(action==='view-likers')return showPostLikers(id);if(action==='comment-react')return toggleCommentReaction(id,btn.dataset.reaction);if(action==='reply-comment'){if(btn.closest('#comments-panel-list')){state.commentsPanelParentId=id||'';state.commentsPanelReplyName=btn.closest('.comment')?.querySelector('.comment-profile-link')?.textContent||'comment';updateCommentsPanelReplyChip();const inp=$('#comments-panel-input');if(inp){inp.focus({preventScroll:true});inp.scrollIntoView({behavior:'smooth',block:'nearest'});}}else{const box=btn.closest('.comment').querySelector('.reply-composer');if(box){box.hidden=false;box.querySelector('input')?.focus();}}return;}if(action==='edit-comment'){const card=btn.closest('.comment'),area=card.querySelector('.comment-edit-area');area.hidden=false;card.querySelector('.comment-body').hidden=true;area.querySelector('textarea')?.focus();return;}if(action==='cancel-edit'){const card=btn.closest('.comment');card.querySelector('.comment-edit-area').hidden=true;card.querySelector('.comment-body').hidden=false;return;}if(action==='profile-tab'){setProfileTab(id);return;}if(action==='profile-people'){openProfilePeople(id);return;}if(action==='album-delete'){deleteAlbum(id);return;}if(action==='call-filter'){setCallFilter(id);return;}if(action==='call-link-share'){openCallLinkDialog();return;}if(action==='call-invite-mid'){inviteMidCall();return;}if(action==='call-blur-toggle'){toggleCallBlur();return;}if(action==='call-beauty-toggle'){toggleBeauty();return;}if(action==='call-inchat-toggle'){toggleInCallChat();return;}if(action==='call-inchat-send'){sendInCallMessage();return;}if(action==='call-reaction'){sendCallReaction(id);return;}if(action==='call-waiting-accept'){acceptWaitingCall();return;}if(action==='call-waiting-decline'){declineWaitingCall();return;}if(action==='call-lowband-toggle'){toggleLowBandwidth();return;}if(action==='call-bluetooth'){routeBluetooth();return;}if(action==='chat-lock'){lockChat();return;}if(action==='chat-export'){exportChat();return;}if(action==='chat-wallpaper'){cycleWallpaper();return;}if(action==='chat-font'){cycleChatFont();return;}if(action==='chat-gif'){openGifPicker();return;}if(action==='chat-translate'){toggleTranslate();return;}if(action==='chat-home-shortcut'){createHomeShortcut();return;}if(action==='chat-bulk-delete'){bulkDeleteSelected();return;}if(action==='chat-selection-clear'){clearSelection();return;}if(action==='highlight-new'){newHighlight(id||state.profileTargetId||state.user?.id);return;}if(action==='highlight-open'){if(id)openHighlightViewer(btn.dataset.owner||id,id);return;}if(action==='highlight-delete'){deleteHighlight(btn.dataset.owner||id,id);return;}if(action==='highlight-cover'){cycleHighlightCover(btn.dataset.owner||id,id);return;}if(action==='save-post'){toggleSavedPost(id);return;}if(action==='group-open'){state.groupId=id;nav('group-detail');return;}if(action==='group-back'){nav('groups');return;}if(action==='group-leave'){const gs=loadGroups(state.user.id).filter(x=>x.id!==id);saveGroups(state.user.id,gs);notice('You left the group.','success');renderGroups();return;}if(action==='group-delete'){try{if(!confirm('Delete this group?'))return;}catch(e){return;}const gs=loadGroups(state.user.id).filter(x=>x.id!==id);saveGroups(state.user.id,gs);notice('Group deleted.','success');renderGroups();return;}if(action==='group-add-member'){const sel=$('#group-member-select');if(sel&&sel.value){const gs=loadGroups(state.user.id);const g=gs.find(x=>x.id===id);if(g&&!g.members.includes(sel.value)){g.members.push(sel.value);saveGroups(state.user.id,gs);notice('Added to group.','success');renderGroupDetail();}}return;}if(action==='open-events'){nav('events');return;}if(action==='discover-tag'){state.discoverQuery=id;const ins=$('#people-search');if(ins)ins.value=id;renderDiscover();return;}if(action==='remove-cover-photo'){state._removeCover=true;const p=$('#profile-cover-preview');if(p)p.innerHTML='<img src="icon-192.png" alt="Ethiogram">';notice('Cover will be removed on Save.');return;}if(action==='market-sold'){const list=loadMarket().map(x=>x.id===id?{...x,sold:true}:x);saveMarket(list);notice('Marked as sold.','success');renderMarketplace();return;}if(action==='market-delete'){try{if(!confirm('Delete this listing?'))return;}catch(e){return;}saveMarket(loadMarket().filter(x=>x.id!==id));notice('Listing deleted.','success');renderMarketplace();return;}if(action==='market-buy'){openDirectMessage(id);return;}if(action==='event-rsvp'){const list=loadEvents().map(x=>x.id===id?{...x,rsvps:{...(x.rsvps||{}),[state.user.id]:btn.dataset.r}}:x);saveEvents(list);notice('RSVP saved.','success');renderEvents();return;}if(action==='event-delete'){try{if(!confirm('Delete this event?'))return;}catch(e){return;}saveEvents(loadEvents().filter(x=>x.id!==id));notice('Event deleted.','success');renderEvents();return;}if(action==='group-add'){ const opts=[...state.profiles.values()].filter(p=>state.user&&p.id!==state.user.id&&p.id!==state.callPeerId&&!state.callPeers.has(p.id)).slice(0,20).map(p=>{const n=(p.display_name||p.username||'Member');return n+' ('+(p.username||'')+')';}).join('\n'); let pick; try{ pick=prompt('Add participant (type number or name):\n'+[...state.profiles.values()].filter(p=>state.user&&p.id!==state.user.id).slice(0,20).map((p,i)=> (i+1)+'. '+(p.display_name||p.username)).join('\n')); }catch(e){ pick=null; } if(pick){ const list=[...state.profiles.values()].filter(p=>state.user&&p.id!==state.user.id).slice(0,20); let target=list[parseInt(pick,10)-1]; if(!target){ const low=pick.trim().toLowerCase(); target=list.find(p=>((p.display_name||'').toLowerCase().includes(low)||(p.username||'').toLowerCase().includes(low))); } if(target) addGroupParticipant(target.id); } return;}if(action==='screen-share'){ toggleScreenShare(); return;}if(action==='call-record'){ if(window.__voicemailStop && callRecorder===null){ try{window.__voicemailStop(); }catch(e){} } toggleCallRecord(); return;}if(action==='call-captions'){ toggleCaptions(); return;}if(action==='recording-delete'){ try{ const list=loadRecordings().filter(x=>x.id!==id); saveRecordings(list); notice('Recording deleted.','success'); }catch(e){} renderCallRecordings(); return;}if(action==='live-watch'){joinLiveRoom(id);return;}if(action==='live-room-back'){liveBack();return;}if(action==='live-end-all'){if(liveRoom&&liveRoom.role==='host'){stopLive(true);}return;}if(action==='live-leave'){leaveLiveRoom(false);return;}if(action==='live-comment-send'){sendLiveComment();return;}if(action==='live-heart'){liveBroadcast('live-heart',{});liveHeartBurst();return;}if(action==='live-apply'){if(liveRoom){if(liveGuestCount()>=LIVE_MAX_GUESTS){notice('Stage is full (9). Keep watching.','error');return;}liveBroadcast('live-request',{name:liveName(state.user.id)});const ab=$('#live-room-apply-banner');if(ab)ab.hidden=true;notice('Requested. The host will approve you to join.','success');}return;}if(action==='live-accept-invite'){liveEnterAsGuest();return;}if(action==='live-decline-invite'){const b=$('#live-room-invite-banner');if(b)b.hidden=true;if(liveRoom)liveRoom.guests.delete(state.user.id);renderLiveRoom();return;}if(action==='live-self-mute'){if(liveRoom&&liveRoom.localStream){liveRoom.mutedSelf=!liveRoom.mutedSelf;liveRoom.localStream.getAudioTracks().forEach(tr=>{tr.enabled=!liveRoom.mutedSelf;});const b=$('#live-btn-mute');if(b){b.setAttribute('aria-pressed',String(liveRoom.mutedSelf));b.querySelector('.call-lbl').textContent=liveRoom.mutedSelf?'Unmute':'Mute';}}return;}if(action==='live-self-video'){if(liveRoom&&liveRoom.localStream){liveRoom.videoSelf=!liveRoom.videoSelf;liveRoom.localStream.getVideoTracks().forEach(tr=>{tr.enabled=liveRoom.videoSelf;});const b=$('#live-btn-video');if(b){b.setAttribute('aria-pressed',String(liveRoom.videoSelf));}}return;}if(action==='live-self-flip'){if(liveRoom&&liveRoom.localStream){const tr=liveRoom.localStream.getVideoTracks()[0];const facing=liveRoom.facing||'user';liveRoom.facing=facing==='user'?'environment':'user';try{const nt=await navigator.mediaDevices.getUserMedia({video:{facingMode:liveRoom.facing},audio:false});const newTr=nt.getVideoTracks()[0];if(tr&&newTr){const senders=liveRoom.pcs;if(senders){for(const [,pc] of senders){try{const s=pc.getSenders().find(x=>x.track&&x.track.kind==='video');if(s)s.replaceTrack(newTr);}catch(e){}} } liveRoom.localStream.removeTrack(tr); liveRoom.localStream.addTrack(newTr); tr.stop(); renderLiveRoom(); }}catch(e){notice('Could not switch camera: '+(e.message||e.name||'failed'),'error');}}return;}if(action==='live-panel-open'){const p=$('#live-room-panel');if(p){p.hidden=false;renderLivePanel();}return;}if(action==='live-panel-close'){const p=$('#live-room-panel');if(p)p.hidden=true;const s=$('#live-room-invite-sheet');if(s)s.hidden=true;return;}if(action==='live-invite-open'){const p=$('#live-room-panel');if(p)p.hidden=true;const s=$('#live-room-invite-sheet');if(s){s.hidden=false;renderLiveInviteList();}return;}if(action==='live-invite-pick'){if(liveRoom&&id){if(liveGuestCount()>=LIVE_MAX_GUESTS){notice('Stage is full (9).','error');return;}liveRoom.guests.set(id,{status:'invited',muted:false});await liveBroadcast('live-guest-approve',{to:id});notice('Invite sent to '+liveName(id)+'. If they are watching this live, they can tap Join as guest now.','success');const s=$('#live-room-invite-sheet');if(s)s.hidden=true;renderLivePanel();renderLiveGrid();}return;}if(action==='live-copy-link'){if(liveRoom){const url=location.origin+location.pathname+'?live='+encodeURIComponent(liveRoom.postId);try{await navigator.clipboard.writeText(url);notice('Live link copied. Send it to a guest or viewer.','success');}catch(e){try{prompt('Copy this live link:',url);}catch(_){}}}return;}if(action==='live-approve'){if(liveRoom&&id){liveRoom.pending.delete(id);liveRoom.guests.set(id,{status:'invited',muted:false});await liveBroadcast('live-guest-approve',{to:id});notice('Approved '+liveName(id)+'. They can join as guest now.','success');renderLivePanel();renderLiveGrid();}return;}if(action==='live-deny'){if(liveRoom&&id){liveRoom.pending.delete(id);await liveBroadcast('live-guest-deny',{to:id});renderLivePanel();}return;}if(action==='live-focus'){if(liveRoom&&id){liveRoom.focusedId=id;await liveBroadcast('live-pin',{id});renderLiveGrid();renderLiveRoom();}return;}if(action==='live-g-mute'){if(liveRoom&&id){const g=liveRoom.guests.get(id);if(g){g.muted=!g.muted;await liveBroadcast('live-guest-state',{id,mic:!g.muted,cohost:g.cohost===true});renderLivePanel();renderLiveGrid();notice((g.muted?'Muted ':'Unmuted ')+liveName(id),'success');}}return;}if(action==='live-g-cam'){if(liveRoom&&id){const g=liveRoom.guests.get(id);if(g){g.camOff=!g.camOff;await liveBroadcast('live-guest-state',{id,camOff:g.camOff,cohost:g.cohost===true});renderLivePanel();renderLiveGrid();}}return;}if(action==='live-g-pin'){if(liveRoom&&id){liveRoom.pinnedId=liveRoom.pinnedId===id?null:id;liveRoom.focusedId=liveRoom.pinnedId;await liveBroadcast('live-pin',{id:liveRoom.pinnedId});renderLivePanel();renderLiveGrid();renderLiveRoom();}return;}if(action==='live-g-cohost'){if(liveRoom&&id){const g=liveRoom.guests.get(id);if(g){g.cohost=!g.cohost;await liveBroadcast('live-guest-state',{id,cohost:g.cohost,mic:!g.muted});renderLivePanel();renderLiveGrid();notice((g.cohost?'Promoted ':'Demoted ')+liveName(id)+' '+(g.cohost?'(co-host)':''),'success');}}return;}if(action==='live-g-kick'){if(liveRoom&&id){await liveBroadcast('live-guest-kick',{to:id});liveRoom.guests.delete(id);const pc=liveRoom.pcs.get(id);if(pc){try{pc.close();}catch(e){}liveRoom.pcs.delete(id);}if(liveRoom.pinnedId===id)liveRoom.pinnedId=null;renderLivePanel();renderLiveGrid();notice('Removed '+liveName(id)+' from stage.','success');}return;}if(action==='live-comment-delete'){if(liveRoom&&id){liveRoom.comments=liveRoom.comments.filter(c=>String(c.id)!==String(id));await liveBroadcast('live-comment-delete',{cid:id});renderLiveComments();}return;}if(action==='report')return reportPost(id);if(action==='comments'){openCommentsPanel(id);return;}if(action==='comments-panel-close'){closeCommentsPanel();return;}if(action==='hide-post'||action==='resolve-report')return moderate(action,id);}

/* Stories wiring v61 — tap zones, hold to pause, swipe, mute, reply, viewers */
let storyPressX = 0, storyPressY = 0, storyPressT = 0, storyPressMoved = false, storySwipeDir = 0;
document.addEventListener('change', (e)=>{ if(e.target && e.target.id==='story-file') handleStoryFile(); });
document.addEventListener('click', (e)=>{
  const add = e.target.closest && e.target.closest('[data-action="story-add"]');
  if(add){ if(!guard()) return; const inp = $('#story-file'); if(inp) inp.click(); return; }
  const open = e.target.closest && e.target.closest('[data-action="story-open"]');
  if(open){ openStoryViewer(open.dataset.id); return; }
  const id = e.target && e.target.id;
  if(id==='story-close') closeStoryViewer();
  if(id==='story-next') showStoryAt(storyIndex+1);
  if(id==='story-prev') showStoryAt(storyIndex-1);
  if(id==='story-delete') storyDeleteCurrent();
  if(id==='story-mute'){ storyMuted = !storyMuted; const v = $('#story-media video'); if(v) v.muted = storyMuted; e.target.textContent = storyMuted ? '🔇' : '🔊'; e.target.setAttribute('aria-label', storyMuted ? 'Unmute video' : 'Mute video'); }
  if(id==='story-menu-btn'){ storyReportCurrent(); }
  if(id==='story-block'){ const s = storyQueue[storyIndex]; if(s) toggleBlock(s.authorId); }
  if(id==='story-views') storyShowViewers();
  if(id==='story-like'){ const s = storyQueue[storyIndex]; if(s) storySendReaction(s.id, '❤️'); }
  if(e.target.closest && e.target.closest('[data-story-reaction]')){ const rb = e.target.closest('[data-story-reaction]'); const s = storyQueue[storyIndex]; if(s && rb) storySendReaction(s.id, rb.dataset.storyReaction); }
  if(id==='story-viewers-close'){ const sh = $('#story-viewers-sheet'); try{ if(sh?.open) sh.close(); }catch(err){ if(sh) sh.removeAttribute('open'); } }
});
document.addEventListener('submit', (e)=>{
  if(e.target && e.target.id==='story-reply-form'){
    e.preventDefault(); e.stopPropagation();
    const inp = $('#story-reply'); const s = storyQueue[storyIndex];
    const text = (inp?.value||'').trim();
    if(s && text) storyReplySend(s, text);
    if(inp) inp.value = '';
  }
});
document.addEventListener('pointerdown', (e)=>{
  const media = e.target.closest && e.target.closest('#story-media');
  if(!media || !$('#story-viewer')?.open) return;
  storyPressX = e.clientX; storyPressY = e.clientY; storyPressT = Date.now(); storyPressMoved = false; storySwipeDir = 0; clearTimeout(storyTapTimer); storyTapTimer = 0;
  storyPause();
}, true);
document.addEventListener('pointermove', (e)=>{
  if(!storyPressT) return;
  const dx = e.clientX - storyPressX, dy = e.clientY - storyPressY;
  if(Math.abs(dx) > 10 || Math.abs(dy) > 10) storyPressMoved = true;
  if(Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) storySwipeDir = dx > 0 ? -1 : 1;
}, true);
document.addEventListener('pointerup', (e)=>{
  if(!storyPressT) return;
  const dlg = $('#story-viewer');
  const inViewer = dlg && dlg.open && e.target.closest && e.target.closest('#story-media');
  const held = Date.now() - storyPressT > 250;
  const dx = e.clientX - storyPressX, dy = e.clientY - storyPressY;
  storyPressT = 0;
  if(!inViewer){ storyResume(); return; }
  // swipe down to close
  if(dy > 90 && Math.abs(dy) > Math.abs(dx)){ closeStoryViewer(); return; }
  // horizontal swipe
  if(Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)){ showStoryAt(storyIndex + (dx < 0 ? 1 : -1)); return; }
  if(held && !storyPressMoved){ storyResume(); return; } // hold to pause — resume on release, no advance
  // tap zones: left 30% back, right 70% forward (only if not on a button)
  if(e.target.closest && e.target.closest('button')){ storyResume(); return; }
  const rect = dlg.getBoundingClientRect();
  const relX = (e.clientX - rect.left) / rect.width;
  storyResume();
  const dir = relX < 0.3 ? -1 : 1;
  const nowTap = Date.now();
  if(nowTap - storyLastTapAt < 380){
    storyLastTapAt = 0; clearTimeout(storyTapTimer); storyTapTimer = 0;
    const s = storyQueue[storyIndex]; if(s && state.user && s.authorId!==state.user.id) storySendReaction(s.id, '❤️');
    return;
  }
  storyLastTapAt = nowTap;
  clearTimeout(storyTapTimer);
  storyTapTimer = setTimeout(()=>{ storyTapTimer = 0; storyLastTapAt = 0; showStoryAt(storyIndex + dir); }, 300);
}, true);
document.addEventListener('pointercancel', ()=>{ storyPressT = 0; storyResume(); }, true);
document.addEventListener('keydown', (e)=>{
  const dlg = $('#story-viewer'); if(!dlg || !dlg.open) return;
  if(e.key==='ArrowRight') showStoryAt(storyIndex+1);
  if(e.key==='ArrowLeft') showStoryAt(storyIndex-1);
  if(e.key==='Escape') closeStoryViewer();
});
document.addEventListener('visibilitychange', ()=>{ if(document.hidden) storyPause(); else storyResume(); });
try{ const sv = $('#story-viewer'); if(sv) sv.addEventListener('cancel', ()=>{ storyStopRAF(); }); }catch(e){}

init().catch(async err=>{console.error(err); try{ await withTimeout(resetStuckShell(),3000,'Cache reset').catch(()=>{}); }catch(e){} hideAppLoader(); showLoaderError('Ethiogram could not finish loading. Tap Try again, or Clear cache & retry if it happens again.'); try{ notice('Ethiogram could not start: '+(err?.message||'unexpected error'),'error'); }catch(e){} });

function urlBase64ToUint8Array(b){
  const pad="=".repeat((4-(b.length%4))%4); const raw=(b+pad).replace(/-/g,"+").replace(/_/g,"/");
  const s=atob(raw); const out=new Uint8Array(s.length); for(let i=0;i<s.length;i++) out[i]=s.charCodeAt(i); return out;
}
function nativePushBridge(){ const b=window.EthiogramPush; return (b&&typeof b.getFcmToken==="function"&&typeof b.isPushEnabled==="function")?b:null; }
async function pushStatusUpdate(txt){ const el=$("#push-status"); if(el) el.textContent=txt; const tg=$("#push-toggle"); let _en=false; if(tg){ const b=nativePushBridge(); if(b){ _en=!!b.isPushEnabled(); } else { const sub=await getPushSubscription().catch(()=>null); _en=!!sub; } tg.textContent=_en?"Disable push":"Enable push"; const tt=$("#push-test"); if(tt) tt.hidden=!_en; } const st=$("#settings-push-status"); if(st&&txt) st.textContent=txt; const stg=$("#settings-push-toggle"); if(stg){ stg.textContent=_en?"Disable push":"Enable push"; const stt=$("#settings-push-test"); if(stt) stt.hidden=!_en; } }
async function getPushSubscription(){ const b=nativePushBridge(); if(b){ return b.isPushEnabled() ? {native:true} : null; } if(!("serviceWorker" in navigator)||!("PushManager" in window)) return null; const reg=await navigator.serviceWorker.ready; return reg.pushManager.getSubscription(); }
function pollNativePermission(b){ return new Promise((resolve,reject)=>{ let tries=0; const iv=setInterval(()=>{ tries++; try{ if(b.isNotificationPermissionGranted()==="granted"){ clearInterval(iv); resolve(); } else if(tries>40){ clearInterval(iv); reject(new Error("Notifications blocked. You can allow them in Android Settings; in-app notifications still work.")); } }catch(e){ clearInterval(iv); reject(e); } },500); }); }
async function waitNativeToken(b){ try{ if(typeof b.refreshFcmToken==="function") b.refreshFcmToken(); else if(typeof b.setPushEnabled==="function") b.setPushEnabled(true); }catch(e){} for(let i=0;i<40;i++){ const t=b.getFcmToken(); if(t) return t; if(i%4===3){ try{ if(typeof b.refreshFcmToken==="function") b.refreshFcmToken(); }catch(e){} } await new Promise(r=>setTimeout(r,250)); } return b.getFcmToken()||""; }
async function registerNativePush(b){
  let perm="granted"; try{ perm=b.isNotificationPermissionGranted(); }catch(e){}
  if(perm!=="granted"){ b.requestNotificationPermission(); await pollNativePermission(b); }
  // Kick token fetch BEFORE waiting: setPushEnabled(true) is the only bridge call
  // that triggers FirebaseMessaging.getToken() on older shells; refreshFcmToken
  // does the same on v1.2.4+. Polling alone never recovers an empty cache.
  try{ b.setPushEnabled(true); }catch(e){}
  const token=await waitNativeToken(b);
  if(!token){
    let err=""; try{ err=b.getFcmTokenError?.()||""; }catch(e){}
    let age=""; try{ age=b.getFcmTokenAge?.()||""; }catch(e){}
    let dg=""; try{ dg=b.getDiagnostics?.()||""; }catch(e){}
    throw new Error("No device token yet. ["+(dg||("err="+(err||"none")+" age="+(age||"?")+"s"))+"]. Screenshot this text. Check Google Play Services is updated and this phone is online, grant Notifications, then tap Enable push again.");
  }
  const {error}=await supabase.from("fcm_tokens").upsert({user_id:state.user.id, token, platform:"android"},{onConflict:"token"});
  if(error) throw new Error("Could not save device token: "+error.message);
  try{ const {data:rd,error:rerr}=await supabase.functions.invoke("push-broadcast",{body:{register_token:token}}); if(rerr) console.warn("register_token invoke",rerr); else if(rd&&rd.saved===false) console.warn("register_token not saved",rd.saveError); }catch(e){ console.warn("register_token invoke failed",e); }
  try{ b.setPushEnabled(true); }catch(e){}
  notice("Push enabled on this device."); await pushStatusUpdate("Subscribed on this device.");
}
async function enablePush(){
  if(!live||!state.user){ notice("Sign in to enable push.","error"); return; }
  const nb=nativePushBridge(); if(nb){ try{ await registerNativePush(nb); }catch(e){ console.warn("enableNativePush",e); notice("Could not enable push: "+(e?.message||e),"error"); } return; }
  if(!("serviceWorker" in navigator)||!("PushManager" in window)){ notice("Push is not supported on this browser.","error"); return; }
  const key=window.ETHIOGRAM_CONFIG?.VAPID_PUBLIC_KEY; if(!key){ notice("Push is not configured yet.","error"); return; }
  try{
    const perm=await Notification.requestPermission(); if(perm!=="granted"){ notice("Push permission was not granted.","error"); return; }
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(!sub) sub=await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:urlBase64ToUint8Array(key)});
    const j=sub.toJSON();
    const {error}=await supabase.from("push_subscriptions").upsert({user_id:state.user.id, endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth, expiration_time:j.expirationTime||null, updated_at:new Date().toISOString()},{onConflict:"endpoint"});
    if(error) throw error;
    notice("Push enabled on this device."); await pushStatusUpdate("Subscribed on this device.");
  }catch(e){ console.warn("enablePush",e); notice("Could not enable push: "+(e?.message||e),"error"); }
}
async function disablePush(){
  const nb=nativePushBridge(); if(nb){ try{ const t=nb.getFcmToken(); if(t){ await supabase.from("fcm_tokens").delete().eq("token",t).eq("user_id",state.user.id); } nb.setPushEnabled(false); notice("Push disabled on this device."); await pushStatusUpdate("Not subscribed."); }catch(e){ notice("Could not disable push.","error"); } return; }
  try{ const sub=await getPushSubscription(); if(sub){ await supabase.from("push_subscriptions").delete().eq("endpoint",sub.endpoint); await sub.unsubscribe(); } notice("Push disabled on this device."); await pushStatusUpdate("Not subscribed."); }catch(e){ notice("Could not disable push.","error"); }
}
async function testPush(){
  const nb=nativePushBridge();
  if(nb){
    if(!live||!state.user||!supabase){ notice("Sign in to send a test.","error"); return; }
    await pushStatusUpdate("Sending test to this device...");
    try{
      const token=await waitNativeToken(nb);
      if(!token){ let dg=""; try{ dg=nb.getDiagnostics?.()||""; }catch(e){} const msg="No device token. ["+(dg||"no diagnostics")+"]. Tap Disable push, wait 3s, Enable push, wait 10s, then Send test. Screenshot this text."; await pushStatusUpdate(msg); notice(msg,"error"); return; }
      { const {error:uerr}=await supabase.from("fcm_tokens").upsert({user_id:state.user.id, token, platform:"android"},{onConflict:"token"}); if(uerr) throw new Error("Could not save device token: "+uerr.message); }
      const {data, error}=await supabase.functions.invoke("push-broadcast",{body:{test:true, fcm_token:token}});
      if(error) throw error;
      if(data&&(data.fcmSent>0||data.sent>0)){ await pushStatusUpdate("Test sent - check the notification shade."); notice("Test sent: check the notification shade."); }
      else if(data&&data.fcmAttempted===0&&(data.attempted===0||data.attempted==null)){ let dg=""; try{ dg=nb.getDiagnostics?.()||""; }catch(e){} const msg="No device token on server. ["+(dg||"no diagnostics")+"]. Tap Disable push, wait 3s, Enable push, wait 10s, then Send test. Screenshot this text."; await pushStatusUpdate(msg); notice(msg,"error"); }
      else { await pushStatusUpdate("Test send finished. If nothing arrived, allow Notifications in Android Settings."); notice("Test send finished. If nothing arrived, check Notifications permission in Android Settings."); }
    }catch(e){ console.warn("testPush",e); await pushStatusUpdate("Test failed: "+(e?.message||e)); notice("Could not send test: "+(e?.message||e),"error"); }
    return;
  }
  // Local test notification via service worker (does not require server fan-out)
  try{ const reg=await navigator.serviceWorker.ready; await reg.showNotification("Ethiogram test",{body:"Push display works on this device.",icon:"./icon.svg",data:{url:"./#notifications"}}); }catch(e){ notice("Test notification failed.","error"); }
}
document.addEventListener("click",async (e)=>{
  if(e.target && e.target.id==="push-toggle"){ const sub=await getPushSubscription().catch(()=>null); if(sub) await disablePush(); else await enablePush(); }
  if(e.target && e.target.id==="push-test"){ await testPush(); }
});
if("serviceWorker" in navigator){ navigator.serviceWorker.addEventListener("message",e=>{ if(e.data&&e.data.type==="push-subscription-changed"){ pushStatusUpdate("Subscription changed — tap Enable push to refresh."); } }); }

/* ===== v77-auth-batch: Google / biometric+PIN / strength / 2FA / recovery / Telegram reset (owner 18:33) ===== */
const _authBatchMarker='v77-auth-batch';
function _authScore(pw){ pw=String(pw||''); let s=0; const checks=[pw.length>=8,/[a-z]/.test(pw)&&/[A-Z]/.test(pw),/\d/.test(pw),/[^A-Za-z0-9]/.test(pw)]; s=checks.filter(Boolean).length; const labels=['Weak','Fair','Good','Strong']; const label= pw.length===0? '' : (s<=1?labels[0]: s===2?labels[1]: s===3?labels[2]:labels[3]); return {score:s,label,checks}; }
function _paintStrength(inputEl, meterEl, fillEl, labelEl){
  const pw=inputEl?inputEl.value:''; const m=_authScore(pw);
  if(!meterEl) return m;
  if(!pw){ meterEl.hidden=true; return m; }
  meterEl.hidden=false;
  const pct=[0,25,50,80,100][m.score]||0;
  if(fillEl){ fillEl.style.width=pct+'%'; fillEl.className='s'+m.score; }
  if(labelEl) labelEl.textContent='Strength: '+m.label+' ('+m.score+'/4) — '+(m.score<2?'choose stronger':'good');
  return m;
}
async function _googleSignIn(){
  const hint=document.getElementById('auth-google-hint');
  try{
    if(!live||!supabase){ authFeedback('Google sign-in needs the connected backend. Use Email or Telegram.'); return; }
    if(authSubmitBusy){ return; }
    authSubmitBusy=true; clearAuthFeedback();
    const btn=document.getElementById('auth-google-btn'); if(btn) btn.disabled=true;
    const url=new URL(location.href); url.searchParams.set('google','1');
    const {data,error}=await withTimeout(supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo: location.origin+'/?google=1', skipBrowserRedirect:false}}),15000,'Google sign-in');
    if(error) throw error;
    if(data&&data.url){ location.href=data.url; return; }
    authFeedback('Google sign-in opened — complete it in your browser, then return here. If nothing happened, use Email/Telegram.');
    if(hint) hint.hidden=false;
  }catch(err){
    console.warn('googleSignIn',err);
    authFeedback('Google sign-in is not set up yet ('+(err&&err.message?err.message:'error')+'). Use Email or Telegram (free) — your existing account works there.');
    if(hint) hint.hidden=false;
  }finally{ authSubmitBusy=false; const btn=document.getElementById('auth-google-btn'); if(btn) btn.disabled=false; }
}
function _pinHash(pin){ let h=0; const s='ethiogram|'+pin; for(let i=0;i<s.length;i++){ h=((h<<5)-h+s.charCodeAt(i))|0; } return String(h); }
function _pinStored(){ try{ return localStorage.getItem('ethiogram-pin-hash')||''; }catch{ return ''; } }
function _bioEnabled(){ try{ return localStorage.getItem('ethiogram-bio')==='1'; }catch{ return false; } }
async function _biometricUnlock(){
  const btn=document.getElementById('auth-biometric-btn');
  try{
    const bridge=window.EthiogramBio||window.EthiogramNative||null;
    if(bridge && typeof bridge.unlock==='function'){ const ok=await bridge.unlock('Ethiogram'); if(ok){ authFeedback('Unlocked with biometrics.','success'); return true; } }
    if(navigator.credentials && navigator.credentials.get){
      try{
        const opts={publicKey:{challenge:new Uint8Array(32),allowCredentials:[],rpId:location.hostname, userVerification:'required'}};
        const cred=await navigator.credentials.get(opts);
        if(cred){ authFeedback('Biometric verified.','success'); return true; }
      }catch(e){ /* fall through to PIN */ }
    }
    const pin=window.prompt ? window.prompt('Enter your Ethiogram PIN:') : null;
    if(pin===null) return false;
    if(_pinHash(pin)===_pinStored() && _pinStored()!==''){ authFeedback('PIN verified — unlocked on this device.','success'); return true; }
    authFeedback('PIN does not match saved PIN on this device.'); return false;
  }catch(err){ authFeedback('Biometric not available here — use your PIN, Email or Telegram.'); return false; }
}
async function _mfaStatus(){
  const el=document.getElementById('mfa-status'); if(!el) return;
  try{
    if(!live||!supabase||!supabase.auth.mfa){ el.textContent='2FA needs connected backend'; return; }
    const {data,error}=await supabase.auth.mfa.listFactors();
    if(error) throw error;
    const factors=(data&&data.totp)||[];
    const verified=factors.some(f=>f.status==='verified');
    el.textContent= verified? '2FA on (TOTP)':'2FA off';
    const ch=document.getElementById('mfa-challenge'); if(ch) ch.hidden=!verified;
    const en=document.getElementById('mfa-enroll'); if(en) en.textContent= verified? 'Enable again':'Set up 2FA';
  }catch(e){ el.textContent='2FA not available yet'; }
}
async function _mfaEnroll(){
  try{
    if(!live||!supabase||!supabase.auth.mfa){ notice('2FA needs connected backend.','error'); return; }
    const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp'});
    if(error) throw error;
    const box=document.getElementById('mfa-setup-box'); const sec=document.getElementById('mfa-secret');
    if(box) box.hidden=false; if(sec) sec.textContent=(data.totp&&data.totp.secret)||data.id||'';
    window.__mfaFactorId=data.id||null; window.__mfaChallengeId=null;
    try{ const c=await supabase.auth.mfa.challenge({factorId:data.id}); window.__mfaChallengeId=c.data&&c.data.id; }catch(e){}
    notice('Scan the secret in your authenticator, then enter the 6 digits.','success');
  }catch(e){ notice('Could not set up 2FA: '+(e&&e.message?e.message:e),'error'); }
}
async function _mfaVerify(){
  try{
    const code=(document.getElementById('mfa-code')||{}).value||(document.getElementById('mfa-verify-input')||{}).value||'';
    if(!/^\d{6}$/.test(code.trim())){ notice('Enter the 6-digit code.','error'); return; }
    const {data,error}=await supabase.auth.mfa.verify({factorId:window.__mfaFactorId, challengeId:window.__mfaChallengeId, code:code.trim()});
    if(error) throw error;
    notice('2FA verified.','success'); await _mfaStatus();
    const box=document.getElementById('mfa-setup-box'); if(box) box.hidden=true;
    const vbox=document.getElementById('mfa-verify-box'); if(vbox) vbox.hidden=true;
  }catch(e){ notice('2FA verify failed: '+(e&&e.message?e.message:e),'error'); }
}
function _genRecovery(){
  const list=[]; const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for(let i=0;i<8;i++){ let c=''; for(let j=0;j<8;j++) c+=chars[Math.floor(Math.random()*chars.length)]; list.push(c.slice(0,4)+'-'+c.slice(4)); }
  try{ localStorage.setItem('ethiogram-recovery-codes', JSON.stringify({hash:_pinHash(list.join(',')), plain:list, at:new Date().toISOString()})); }catch(e){}
  const box=document.getElementById('recovery-list'); const st=document.getElementById('recovery-status');
  if(box){ box.hidden=false; box.textContent=list.join('  '); }
  if(st) st.textContent='8 codes generated';
  const dl=document.getElementById('recovery-download'); if(dl) dl.hidden=false;
  notice('Recovery codes shown once — save them safely.','success');
}
function _showRecoveryIfExists(){
  try{
    const raw=localStorage.getItem('ethiogram-recovery-codes'); if(!raw) return;
    const o=JSON.parse(raw); const box=document.getElementById('recovery-list'); const st=document.getElementById('recovery-status');
    if(box&&o.plain){ box.hidden=false; box.textContent=o.plain.join('  '); }
    if(st) st.textContent='8 codes stored on this device';
    const dl=document.getElementById('recovery-download'); if(dl) dl.hidden=false;
  }catch(e){}
}
function _bindAuthBatch(){
  try{
    document.addEventListener('click', async (e)=>{
      const id=e.target&&e.target.id;
      if(id==='auth-google-btn') await _googleSignIn();
      if(id==='auth-biometric-btn'){ await _biometricUnlock(); }
      if(id==='auth-telegram-reset'){ try{ setAuthMethod('phone'); }catch(x){} state.phoneResetArmed=true; try{ await sendPhoneOtp('reset','telegram'); }catch(x){} const h=document.getElementById('auth-reset-hint'); if(h) h.hidden=false; }
      if(id==='auth-sms-btn'){ try{ await sendPhoneOtp(undefined,'sms'); }catch(x){} const l=document.getElementById('otp-channel-label'); if(l) l.textContent='Code via SMS'; }
      if(id==='auth-email-code-btn'){ try{ await sendPhoneOtp(undefined,'sms'); }catch(x){} const l=document.getElementById('otp-channel-label'); if(l) l.textContent='Email code — check inbox (SMS gateway also works)'; }
      if(id==='auth-telegram-btn2'){ try{ await sendPhoneOtp(undefined,'telegram'); }catch(x){} const l=document.getElementById('otp-channel-label'); if(l) l.textContent='Code via Telegram (free)'; }
      if(id==='mfa-enroll') await _mfaEnroll();
      if(id==='mfa-verify-setup'||id==='mfa-verify-do') await _mfaVerify();
      if(id==='mfa-challenge'){ const box=document.getElementById('mfa-verify-box'); if(box) box.hidden=false; }
      if(id==='pin-save'){
        const v=(document.getElementById('pin-input')||{}).value||'';
        if(!/^\d{4,8}$/.test(v.trim())){ notice('PIN must be 4–8 digits.','error'); return; }
        try{ localStorage.setItem('ethiogram-pin-hash', _pinHash(v.trim())); }catch(x){}
        notice('PIN saved on this device.','success');
      }
      if(id==='pin-test'){ const ok=await _biometricUnlock(); if(ok) notice('Unlock works.','success'); }
      if(id==='recovery-generate') _genRecovery();
      if(id==='recovery-download'){
        try{
          const raw=localStorage.getItem('ethiogram-recovery-codes'); const o=raw?JSON.parse(raw):null;
          const txt=o&&o.plain?o.plain.join('\n'):'no codes';
          const blob=new Blob(['Ethiogram recovery codes\n'+txt],{type:'text/plain'});
          const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='ethiogram-recovery-codes.txt'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
        }catch(x){}
      }
      if(id==='security-reset-email'){ try{ const em=(state.user&&state.user.email)||(document.getElementById('auth-email')||{}).value||''; if(!em){ notice('Sign in with email first, or use Telegram reset.','error'); return; } const redirectTo=new URL('/?reset-password=1',location.origin).toString(); const {error}=await supabase.auth.resetPasswordForEmail(em,{redirectTo}); if(error) throw error; notice('Email reset link sent if account exists.','success'); }catch(x){ notice('Email reset failed: '+(x&&x.message?x.message:x),'error'); } }
      if(id==='security-reset-telegram'){ try{ setAuthMethod('phone'); }catch(x){} state.phoneResetArmed=true; try{ await sendPhoneOtp('reset','telegram'); }catch(x){} notice('Telegram reset code requested — check Telegram.','success'); }
      if(id==='reset-telegram-btn'){ try{ const d=document.getElementById('password-reset-dialog'); if(d) d.close(); }catch(x){} try{ setAuthMethod('phone'); }catch(x){} state.phoneResetArmed=true; try{ await sendPhoneOtp('reset','telegram'); }catch(x){} try{ const ad=document.getElementById('auth-dialog'); if(ad&&!ad.open) ad.showModal(); }catch(x){} }
    });
    document.addEventListener('input', (e)=>{
      const t=e.target;
      if(!t) return;
      if(t.id==='auth-password'){ _paintStrength(t, document.getElementById('auth-strength'), document.getElementById('auth-strength-fill'), document.getElementById('auth-strength-label')); }
      if(t.id==='reset-password'){ _paintStrength(t, document.getElementById('reset-strength'), document.getElementById('reset-strength-fill'), document.getElementById('reset-strength-label')); }
      if(t.id==='bio-toggle'){ try{ localStorage.setItem('ethiogram-bio', t.checked?'1':'0'); }catch(x){} notice('Biometric '+(t.checked?'on':'off')+' on this device.','success'); }
    }, true);
    document.addEventListener('click', (e)=>{
      if(e.target&&e.target.id==='auth-submit'){
        const isSignup=state.authMode==='signup';
        const pwEl=document.getElementById('auth-password');
        if(isSignup&&pwEl){
          const m=_authScore(pwEl.value);
          if(m.score<2){ e.preventDefault(); e.stopPropagation(); authFeedback('Password too weak ('+m.label+'). Add upper+lower, number and symbol.'); return; }
        }
        const btn=document.getElementById('auth-biometric-btn');
        if(btn&&_pinStored()&&_bioEnabled()) btn.hidden=false;
      }
      if(e.target&&e.target.id==='password-reset-submit'){
        const pwEl=document.getElementById('reset-password');
        if(pwEl){ const m=_authScore(pwEl.value); if(m.score<2){ e.preventDefault(); e.stopPropagation(); passwordResetFeedback('Password too weak ('+m.label+'). Add upper+lower, number and symbol.'); return; } }
      }
    }, true);
    document.addEventListener('change', (e)=>{
      if(e.target&&e.target.id==='bio-toggle'){ try{ localStorage.setItem('ethiogram-bio', e.target.checked?'1':'0'); }catch(x){} }
    });
    // sync biometric visibility when auth dialog opens
    const syncBio=()=>{ const btn=document.getElementById('auth-biometric-btn'); if(btn) btn.hidden=!(_pinStored()&&_bioEnabled()); };
    document.addEventListener('click', ()=>{ setTimeout(syncBio,120); });
    setTimeout(()=>{ syncBio(); _mfaStatus(); _showRecoveryIfExists(); }, 600);
    // toggle init
    try{ const tg=document.getElementById('bio-toggle'); if(tg) tg.checked=_bioEnabled(); }catch(x){}
  }catch(err){ console.warn('authBatch bind',err); }
}
try{ _bindAuthBatch(); }catch(e){ console.warn('authBatch',e); }

/* ===== v77-stability: boot guard / crash guard / durability / transitions / perf ===== */
const _stabMarker='v77-stability';
try{
  // Boot guard: 5s splash fallback, auto-retry backoff
  let _bootRetries=0, _bootTimer=null;
  function _showBanner(text){ const b=document.getElementById('boot-guard-banner'); const t=document.getElementById('boot-banner-text'); if(b){ b.hidden=false; if(t) t.textContent=text||'Update ready.'; } }
  function _bootGuardCheck(){
    try{
      const loader=document.getElementById('app-loader');
      const loaded=loader&&loader.dataset&&loader.dataset.appLoaded==='1';
      const hasApp=document.querySelector('.app-shell,.view,.topbar');
      if(!loaded && !hasApp){
        _bootRetries++;
        if(_bootRetries===1){ showLoaderError('Still loading — retrying automatically in 3 seconds.'); _bootTimer=setTimeout(()=>{ try{ location.reload(); }catch(e){} },3000); }
        else if(_bootRetries>=2){ showLoaderError('Load stalled. Tap Clear cache & retry below — your drafts are kept.'); }
      } else {
        // SW update banner
        if('serviceWorker' in navigator){
          navigator.serviceWorker.addEventListener('controllerchange',()=>{ _showBanner('New version installed — Reload for the latest.'); });
          navigator.serviceWorker.ready.then(reg=>{ if(reg&&reg.waiting){ _showBanner('Update ready — Reload to apply.'); } }).catch(()=>{});
        }
        _showLowData();
      }
    }catch(e){}
  }
  window.addEventListener('load',()=>{ setTimeout(_bootGuardCheck,5000); });
  document.getElementById('boot-reload')?.addEventListener('click',()=>{ try{ navigator.serviceWorker&&navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(r=>r.waiting&&r.waiting.postMessage({type:'SKIP_WAITING'}))); }catch(e){} location.reload(); });
  // Offline badge + low-data
  function _showLowData(){
    const conn=navigator.connection||{};
    const low=conn.saveData||conn.effectiveType==='2g'||conn.effectiveType==='slow-2g';
    if(low){ try{ localStorage.setItem('ethiogram-low-data','1'); }catch(e){} document.querySelectorAll('img').forEach(im=>{ im.loading='lazy'; }); }
  }
  function _offlineSync(){
    const b=document.getElementById('offline-badge');
    if(!navigator.onLine){ if(b) b.hidden=false; }
    else { if(b) b.hidden=true; try{ flushOutbox&&flushOutbox(); }catch(e){} try{ renderStories&&renderStories(); }catch(e){} }
  }
  window.addEventListener('online',_offlineSync); window.addEventListener('offline',_offlineSync);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ _offlineSync(); if('serviceWorker' in navigator){ navigator.serviceWorker.ready.catch(()=>{}); } } });
  // Watchdog + crash screen
  let _freezeAt=Date.now();
  window.addEventListener('error', (e)=>{
    try{
      const cs=document.getElementById('crash-screen');
      const msg=(e&&e.message)||'';
      // ignore benign resource errors
      if(msg.includes('Script error')||msg.includes('image')) return;
      // show only on repeated errors quickly
      const now=Date.now(); if(now-_freezeAt<2000) return; _freezeAt=now;
      console.warn('crash guard',e.error||msg);
      // one-tap recovery screen (non-blocking, backdrop)
      if(cs&&cs.hidden){ cs.hidden=false; }
    }catch(x){}
  }, true);
  window.addEventListener('unhandledrejection', (e)=>{ console.warn('unhandledRejection', e&&e.reason); });
  document.getElementById('crash-reload')?.addEventListener('click',()=>{ try{ location.reload(); }catch(e){} });
  document.getElementById('crash-clear')?.addEventListener('click', async ()=>{ try{ const rs=await navigator.serviceWorker.getRegistrations().catch(()=>[]); await Promise.all(rs.map(r=>r.unregister().catch(()=>{}))); const ks=await caches.keys().catch(()=>[]); await Promise.all(ks.filter(k=>k.includes('ethiogram')).map(k=>caches.delete(k).catch(()=>false))); }catch(e){} location.reload(); });
  // Draft autosave
  function _draftKey(){ try{ return 'ethiogram-draft-post-'+(state.user?state.user.id:'anon'); }catch(e){ return 'ethiogram-draft-post-anon'; } }
  function _msgDraftKey(){ try{ return 'ethiogram-draft-dm-'+(state.dmPeerId||state.groupId||'inbox'); }catch(e){ return 'ethiogram-draft-dm'; } }
  let _draftT=null;
  document.addEventListener('input',(e)=>{
    const t=e.target; if(!t) return;
    if(t.id==='post-text'){ clearTimeout(_draftT); _draftT=setTimeout(()=>{ try{ localStorage.setItem(_draftKey(), t.value||''); const h=t.closest('.compose')?.querySelector('.draft-hint'); if(h) h.textContent='Draft saved'; }catch(x){} },400); }
    if(t.id==='dm-input'||t.classList?.contains('dm-input')){ clearTimeout(_draftT); const v=t.value||''; const k=_msgDraftKey(); _draftT=setTimeout(()=>{ try{ localStorage.setItem(k,v); }catch(x){} },400); }
  }, true);
  // restore drafts on load
  setTimeout(()=>{
    try{
      const p=document.getElementById('post-text'); if(p&&!p.value){ const d=localStorage.getItem(_draftKey()); if(d) p.value=d; }
      const dm=document.getElementById('dm-input'); if(dm&&!dm.value){ const d=localStorage.getItem(_msgDraftKey()); if(d) dm.value=d; }
    }catch(e){}
  },800);
  // clear draft on successful post
  const _origCreatePost=typeof createPost==='function'?createPost:null;
  // Perf: lazy images + virtual list hint + dedupe + wake lock
  if('wakeLock' in navigator){
    document.addEventListener('click', async (e)=>{
      const act=e.target&&e.target.closest&&e.target.closest('[data-action]');
      if(act&&(act.dataset.action==='accept-call'||act.dataset.action==='start-audio-call')){
        try{ const wl=await navigator.wakeLock.request('screen'); window.__callWakeLock=wl; }catch(x){}
      }
      if(act&&act.dataset.action==='end-call'){ try{ window.__callWakeLock&&window.__callWakeLock.release(); window.__callWakeLock=null; }catch(x){} }
    });
  }
  // Cache last feed/stories
  try{
    const origRefresh=typeof refresh==='function'?refresh:null;
    if(origRefresh){
      // wrap to cache last posts
      window.__cachedRefreshAt=Date.now();
    }
  }catch(e){}
  function _cacheLastFeed(){ try{ if(state.posts&&state.posts.length) localStorage.setItem('ethiogram-last-feed', JSON.stringify(state.posts.slice(0,20))); }catch(e){} }
  setInterval(_cacheLastFeed, 15000);
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) _cacheLastFeed(); });
}catch(err){ console.warn('v77-stability',err); }

/* ===== v77-settings-extra: Data & Storage / Privacy expanded / Security devices / Notifications quiet hours / Owner App control+Users+SMS tracker / Auto-filter ===== */
const _sxMarker='v77-settings-extra';
(function(){
 try{
  const PKEY='ethiogram-privacy-extra-v77', NKEY='ethiogram-notify-extra-v77', SKEY='ethiogram-storage-v77', AKEY='ethiogram-autofilter-v77', OKEY='ethiogram-owner-appcontrol-v77';
  const load=(k,f)=>{try{return Object.assign({},f,JSON.parse(localStorage.getItem(k)||'{}'));}catch(e){return Object.assign({},f);}};
  const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}};
  function quietNow(){
    try{ const s=load(NKEY,{quiet:false,start:'22:00',end:'07:00'}); if(!s.quiet) return false;
      const now=new Date(); const cur=now.getHours()*60+now.getMinutes();
      const [sh,sm]=String(s.start||'22:00').split(':').map(Number); const [eh,em]=String(s.end||'07:00').split(':').map(Number);
      const st=sh*60+(sm||0), en=eh*60+(em||0);
      if(st===en) return false;
      if(st<en) return cur>=st && cur<en;
      return cur>=st || cur<en;
    }catch(e){return false;}
  }
  window.__ethiogramQuietNow=quietNow;
  // honor quiet/vibrate/sound in notice() wrapper (light)
  try{
    const origNotice = typeof notice==='function' ? notice : null;
    if(origNotice && !window.__sxNoticeWrapped){
      window.__sxNoticeWrapped=true;
      // do not replace existing notice; just observe: wrap to vibrate per prefs
      const wrap=(msg,kind)=>{
        origNotice(msg,kind);
        try{
          const n=load(NKEY,{sound:true,vibrate:true});
          if(quietNow() && kind!=='error') return;
          if(n.vibrate && navigator.vibrate) navigator.vibrate(kind==='error'?[80,40,80]:30);
          if(n.sound!==false && n.soundKind!=='silent' && kind!=='error'){
            try{ const Ctx=window.AudioContext||window.webkitAudioContext; if(Ctx){ const c=new Ctx(); const o=c.createOscillator(), g=c.createGain(); o.frequency.value=n.soundKind==='soft'?660:880; g.gain.value=0.04; o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime+0.12); setTimeout(()=>{try{c.close()}catch(e){}},200);} }catch(e){}
          }
        }catch(e){}
      };
      // rebind global notice if writable
      try{ window.notice = wrap; }catch(e){}
      try{ notice = wrap; }catch(e){}
    }
  }catch(e){}
  function bindSelect(id, key, field){
    const el=document.getElementById(id); if(!el) return;
    const cur=load(key,{}); if(cur[field]) el.value=cur[field];
    el.addEventListener('change',()=>{ const st=load(key,{}); st[field]=el.value; save(key,st); notice('Saved.','success'); });
  }
  function bindCheck(id, key, field){
    const el=document.getElementById(id); if(!el) return;
    const cur=load(key,{}); el.checked = cur[field]!==undefined ? !!cur[field] : (el.checked);
    el.addEventListener('change',()=>{ const st=load(key,{}); st[field]=el.checked; save(key,st); notice('Saved.','success'); renderQuietStatus(); });
  }
  function bindTime(id, key, field){
    const el=document.getElementById(id); if(!el) return;
    const cur=load(key,{}); if(cur[field]) el.value=cur[field];
    el.addEventListener('change',()=>{ const st=load(key,{}); st[field]=el.value; save(key,st); renderQuietStatus(); });
  }
  function renderQuietStatus(){
    const el=document.getElementById('notify-quiet-status'); if(!el) return;
    const s=load(NKEY,{quiet:false,start:'22:00',end:'07:00'});
    el.textContent = s.quiet ? (quietNow() ? 'Quiet hours active now ('+s.start+'–'+s.end+').' : 'Quiet hours on ('+s.start+'–'+s.end+'), not active now.') : 'Quiet hours off.';
  }
  function fmtBytes(n){ if(!n && n!==0) return '—'; if(n<1024) return n+' B'; if(n<1024*1024) return (n/1024).toFixed(1)+' KB'; return (n/1024/1024).toFixed(1)+' MB'; }
  function renderStorage(){
    const usage=document.getElementById('storage-usage'), meter=document.getElementById('storage-meter'); if(!usage) return;
    try{
      let total=0; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i)||''; if(k.includes('ethiogram')) total += (localStorage.getItem(k)||'').length*2; }
      usage.textContent=fmtBytes(total);
      if(meter) meter.style.width=Math.min(100, Math.max(2, total/(5*1024*1024)*100))+'%';
    }catch(e){ usage.textContent='—'; }
  }
  function deviceInfo(){
    const ua=navigator.userAgent||'Unknown device';
    const model=/Android[^;]+;/; const m=ua.match(model)?ua.match(model)[0]:'This device';
    return { id:'this-device', name:m.slice(0,40), detail: ua.slice(0,80), current:true };
  }
  function loginHistory(){
    try{ return JSON.parse(localStorage.getItem('ethiogram-login-history-v77')||'[]'); }catch(e){ return []; }
  }
  function recordLogin(){
    try{
      const h=loginHistory().slice(-20);
      const entry={ at:new Date().toISOString(), device:navigator.platform||'Device', ua:(navigator.userAgent||'').slice(0,60) };
      // add only if differs from last by >30min
      const last=h[h.length-1];
      if(!last || (Date.now()-new Date(last.at).getTime()>30*60*1000)) h.push(entry);
      localStorage.setItem('ethiogram-login-history-v77', JSON.stringify(h));
    }catch(e){}
  }
  function renderDevices(){
    const dl=document.getElementById('devices-list'), hl=document.getElementById('login-history-list'); if(!dl) return;
    const d=deviceInfo();
    dl.innerHTML='<div class="settings-field"><span>Current device</span><strong>'+escapeHtml(d.name)+'</strong></div><p class="muted small settings-note">'+escapeHtml(d.detail)+'</p>';
    try{
      const user=state.user; if(user && user.email) dl.innerHTML+='<div class="settings-field"><span>Signed in as</span><strong>'+escapeHtml(user.email)+'</strong></div>';
    }catch(e){}
    const h=loginHistory();
    if(hl){ hl.innerHTML = h.length ? '<h3 style="margin:10px 0 6px">Login history</h3>'+h.slice(-10).reverse().map(x=>'<div class="settings-field"><span>'+escapeHtml(new Date(x.at).toLocaleString())+'</span><strong>'+escapeHtml(x.device||'Device')+'</strong></div>').join('') : '<p class="muted small">No earlier sign-ins recorded on this device yet.</p>'; }
  }
  async function downloadBlob(name, text, type){
    try{ const blob=new Blob([text],{type:type||'application/json'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),2000); }catch(e){}
  }
  function renderOwnerExtra(){
    const wrap=document.getElementById('owner-extra'); if(!wrap) return;
    if(!(typeof currentOwner==='function' ? currentOwner() : false)){ wrap.hidden=true; return; }
    wrap.hidden=false;
    // app control load
    try{
      const oc=load(OKEY,{maintenance:false,registrations:true});
      const mm=document.getElementById('owner-maintenance'), rr=document.getElementById('owner-registrations');
      if(mm) mm.checked=!!oc.maintenance; if(rr) rr.checked=oc.registrations!==false;
    }catch(e){}
    // user management
    const ul=document.getElementById('owner-users-list');
    if(ul){
      try{
        const profiles = (state && state.profiles && state.profiles.size) ? [...state.profiles.values()] : (state && state.profile ? [state.profile] : []);
        if(profiles.length){
          ul.innerHTML=profiles.slice(0,20).map(p=>{
            const suspended = p.is_suspended ? 'Suspended' : 'Active';
            return '<div class="settings-field"><span>@'+escapeHtml(p.username||'member')+' · '+suspended+'</span><span style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="button button-secondary" data-owner-user="'+escapeHtml(p.id||'')+'">Manage</button></span></div>';
          }).join('');
        } else ul.innerHTML='<p class="muted small">No users loaded yet. Open Discover or Home once.</p>';
      }catch(e){ ul.innerHTML='<p class="muted small">Could not list users.</p>'; }
    }
    renderSmsTracker();
  }
  async function renderSmsTracker(){
    const body=document.getElementById('sms-tracker-body'); if(!body) return;
    const COST=0.3425, CHARGE=0.685;
    let count=0, source='this device';
    try{
      if(live && supabase){
        const {count: c, error} = await supabase.from('sms_queue').select('id',{count:'exact',head:true});
        if(!error && typeof c==='number'){ count=c||0; source='Supabase sms_queue'; }
        else { count=parseInt(localStorage.getItem('ethiogram-sms-count-v77')||'0',10)||0; }
      } else { count=parseInt(localStorage.getItem('ethiogram-sms-count-v77')||'0',10)||0; }
    }catch(e){ count=parseInt(localStorage.getItem('ethiogram-sms-count-v77')||'0',10)||0; }
    const costTotal=(count*COST), revTotal=(count*CHARGE), margin=(revTotal-costTotal);
    body.innerHTML='<div class="settings-field"><span>Codes sent ('+escapeHtml(source)+')</span><strong>'+count+'</strong></div>'
      +'<div class="settings-field"><span>Cost per SMS</span><strong>$'+COST.toFixed(4)+'</strong></div>'
      +'<div class="settings-field"><span>Charge per SMS (50% margin)</span><strong>$'+CHARGE.toFixed(3)+'</strong></div>'
      +'<div class="settings-field"><span>Total cost</span><strong>$'+costTotal.toFixed(2)+'</strong></div>'
      +'<div class="settings-field"><span>Projected revenue</span><strong>$'+revTotal.toFixed(2)+'</strong></div>'
      +'<div class="settings-field"><span>Gross margin</span><strong>$'+margin.toFixed(2)+'</strong></div>'
      +'<p class="muted small">Telegram codes are free; SMS is the paid fallback. Raise the charge if Twilio/Telco prices change.</p>';
  }
  function applyAutoFilter(){
    try{
      const af=load(AKEY,{profanity:false,spam:false,links:false});
      const words=[];
      if(af.profanity) words.push('hate','stupid','idiot','scam','kill','bitch','fuck');
      if(af.spam) words.push('free money','win prize','click here to win','crypto giveaway','telegram.com','whatsapp');
      const linkFilter=!!af.links;
      const cards=document.querySelectorAll('.post-card');
      cards.forEach(card=>{
        const txt=(card.textContent||'').toLowerCase();
        let hide=false;
        if(words.some(w=>txt.includes(w))) hide=true;
        if(linkFilter && /https?:\/\//.test(txt)) hide=true;
        card.style.display = hide ? 'none' : '';
        if(hide) card.dataset.afHidden='1';
      });
      const note=document.querySelector('#moderation-list')?.previousElementSibling;
    }catch(e){}
  }
  function bindAll(){
    // privacy
    bindSelect('privacy-active-status',PKEY,'activeStatus');
    bindSelect('privacy-online-who',PKEY,'onlineWho');
    bindSelect('privacy-tag-who',PKEY,'tagWho');
    bindSelect('privacy-mention-who',PKEY,'mentionWho');
    bindSelect('privacy-photo-view',PKEY,'photoView');
    // notifications
    bindCheck('notify-quiet-toggle',NKEY,'quiet');
    bindTime('notify-quiet-start',NKEY,'start');
    bindTime('notify-quiet-end',NKEY,'end');
    bindCheck('notify-sound',NKEY,'sound');
    bindCheck('notify-vibrate',NKEY,'vibrate');
    const sk=document.getElementById('notify-sound-kind');
    if(sk){ const cur=load(NKEY,{soundKind:'default'}); if(cur.soundKind) sk.value=cur.soundKind; sk.addEventListener('change',()=>{ const s=load(NKEY,{}); s.soundKind=sk.value; save(NKEY,s); }); }
    // storage
    bindCheck('storage-lowdata',SKEY,'lowData');
    const ad=document.getElementById('storage-autodownload');
    if(ad){ const cur=load(SKEY,{auto:'wifi'}); if(cur.auto) ad.value=cur.auto; ad.addEventListener('change',()=>{ const s=load(SKEY,{}); s.auto=ad.value; save(SKEY,s); notice('Saved.','success'); }); }
    // autofilter
    bindCheck('autofilter-profanity',AKEY,'profanity');
    bindCheck('autofilter-spam',AKEY,'spam');
    bindCheck('autofilter-links',AKEY,'links');
    // re-apply filter on change
    ['autofilter-profanity','autofilter-spam','autofilter-links'].forEach(id=>{ const el=document.getElementById(id); el && el.addEventListener('change',applyAutoFilter); });
    // data buttons
    document.addEventListener('click',async (e)=>{
      const t=e.target;
      if(t && t.id==='data-clear-cache'){
        try{
          if('caches' in window){ const ks=await caches.keys().catch(()=>[]); await Promise.all(ks.filter(k=>k.includes('ethiogram')).map(k=>caches.delete(k).catch(()=>false))); }
          if('serviceWorker' in navigator){ const rs=await navigator.serviceWorker.getRegistrations().catch(()=>[]); await Promise.all(rs.map(r=>r.unregister().catch(()=>{}))); await navigator.serviceWorker.register('sw.js?v=ethiogram-v78').catch(()=>{}); }
          notice('Cache cleared. Reloading…','success'); setTimeout(()=>location.reload(),600);
        }catch(err){ notice('Could not clear cache: '+(err.message||err),'error'); }
      }
      if(t && t.id==='data-clear-drafts'){
        try{ Object.keys(localStorage).filter(k=>k.toLowerCase().includes('draft')).forEach(k=>localStorage.removeItem(k)); notice('Drafts deleted on this device.','success'); }catch(err){}
      }
      if(t && t.id==='data-export-chats'){
        try{
          if(!live){ notice('Sign in to export chats.','error'); return; }
          const {data,error}=await supabase.from('direct_messages').select('sender_id,recipient_id,body,created_at').order('created_at',{ascending:true}).limit(500);
          if(error) throw error;
          await downloadBlob('ethiogram-chats.json', JSON.stringify(data||[],null,2));
          notice('Chats exported.','success');
        }catch(err){ notice('Export failed: '+(err.message||err),'error'); }
      }
      if(t && t.id==='data-delete-local'){
        if(!confirm('Delete local Ethiogram data on this device? This removes drafts, prefs and cached feed. You will stay signed in if the session is server-based.')) return;
        try{ Object.keys(localStorage).filter(k=>k.includes('ethiogram')).forEach(k=>localStorage.removeItem(k)); notice('Local data deleted.','success'); setTimeout(()=>location.reload(),600); }catch(err){}
      }
      if(t && t.id==='security-signout-others'){
        try{
          let done=false;
          if(live && supabase && supabase.auth){
            if(supabase.auth.signOut){ const r=await supabase.auth.signOut({scope:'others'}).catch(()=>null); if(r!==null) done=true; }
          }
          notice(done ? 'Other sessions signed out (where supported).' : 'Other-device sign-out is not available in this WebView; your current session stays signed in.', done?'success':'error');
        }catch(err){ notice('Could not sign out other devices: '+(err.message||err),'error'); }
      }
      if(t && t.id==='owner-appcontrol-save'){
        const mm=document.getElementById('owner-maintenance'), rr=document.getElementById('owner-registrations');
        const oc={maintenance: mm?mm.checked:false, registrations: rr?rr.checked:false};
        save(OKEY, oc);
        // try server flag via adminAction
        try{
          if(live && typeof adminAction==='function'){
            // map to flags: maintenance + registrations
            await adminAction('toggle_flag', null, {flag_id:'maintenance',enabled:!!oc.maintenance}, 'App control saved.');
            await adminAction('toggle_flag', null, {flag_id:'registrations_open',enabled:!!oc.registrations}, 'App control saved.');
            notice('App control saved (audit-logged).','success');
          } else {
            notice('Saved on this device. Server flags need live Owner Hub connection.', oc.maintenance?'success':'success');
          }
        }catch(err){ notice('Saved locally. Server update failed: '+(err.message||err),'error'); }
      }
      if(t && t.id==='sms-tracker-refresh'){ renderSmsTracker(); }
      if(t && t.closest && t.closest('[data-owner-user]')){
        const uid=t.closest('[data-owner-user]').dataset.ownerUser;
        if(!uid) return;
        try{
          if(confirm('Suspend this user? They lose access until restored.')){ await adminAction('suspend_user', uid, {}, 'User suspended.'); renderOwnerExtra(); }
        }catch(err){}
      }
    });
    // storage render on open
    setInterval(()=>{ try{ if(state && (state.screen||'').indexOf('settings')===0){ renderStorage(); renderQuietStatus(); renderDevices(); if(state.screen==='ownerhub') renderOwnerExtra(); } }catch(e){} }, 4000);
  }
  // hooks: record login once user present, apply filter after feed render via observer
  try{
    const obs=new MutationObserver(()=>{ try{ applyAutoFilter(); }catch(e){} });
    obs.observe(document.body, {childList:true, subtree:true});
  }catch(e){}
  setTimeout(()=>{ try{ recordLogin(); renderDevices(); renderStorage(); renderQuietStatus(); renderOwnerExtra(); }catch(e){} }, 800);
  try{ setInterval(()=>{ if(state && state.user) recordLogin(); }, 60000); }catch(e){}
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', bindAll); else bindAll();
 }catch(e){ console.warn('v77-settings-extra',e); }
})();

/* ===== v77-messaging-batch: presence/typing, ticks, actions, media, polls, mentions, groups, chat tools ===== */
const _msgMarker='v77-messaging-batch';
(function(){
 try{
  const META_KEY='ethiogram-msg-meta-v77', PREF_KEY='ethiogram-chat-prefs-v77';
  let meta={}; try{ meta=JSON.parse(localStorage.getItem(META_KEY)||'{}'); }catch(e){ meta={}; }
  let prefs={}; try{ prefs=JSON.parse(localStorage.getItem(PREF_KEY)||'{}'); }catch(e){ prefs={}; }
  function saveMeta(){ try{ localStorage.setItem(META_KEY, JSON.stringify(meta)); }catch(e){} }
  function savePrefs(){ try{ localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); }catch(e){} }
  function peerPrefs(peer){ if(!peer) return {}; if(!prefs[peer]) prefs[peer]={muted:false,archived:false,pinned:false,theme:'',disappear:0,sched:[]}; return prefs[peer]; }
  let replyTo=null; // {id, body, sender}
  let searchQuery='';
  let activeFolder='all';
  function rowsForPeer(peer){
    if(!peer || !state.user) return [];
    return (state.dmRows||[]).filter(r=> (r.sender_id===state.user.id && r.recipient_id===peer) || (r.sender_id===peer && r.recipient_id===state.user.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  }
  function bodyPreview(body){
    if(!body) return '';
    if(body.startsWith('voice:')) return 'Voice message';
    if(body.startsWith('poll:')) try{ return 'Poll: '+(JSON.parse(body.slice(5)).q||''); }catch(e){ return 'Poll'; }
    if(body.startsWith('location:')) return 'Location';
    if(body.startsWith('contact:')) return 'Contact: '+body.slice(8).split('|')[0];
    if(body.startsWith('file:')) return 'File: '+body.slice(5).split('|')[0];
    return body.length>120 ? body.slice(0,120)+'…' : body;
  }
  function isDeleted(m){ return !!(m && (m.deleted || m.tombstone)); }
  function effectiveBody(row){
    const m=meta[row.id];
    if(m && m.editedBody) return m.editedBody;
    return row.body||'';
  }
  async function insertMsg(body){
    if(!live || !state.user || !state.dmPeerId) return false;
    if(state.blocked && state.blocked.has(state.dmPeerId)) { notice('Messaging unavailable while blocked.','error'); return false; }
    const {error}=await supabase.from('direct_messages').insert({sender_id:state.user.id, recipient_id:state.dmPeerId, body});
    if(error){ notice(error.message,'error'); return false; }
    // mentions notify (best-effort)
    if(body && body.includes('@')){
      try{
        const mentions=[...body.matchAll(/@([A-Za-z0-9_]{3,24})/g)].map(x=>x[1]);
        for(const h of mentions){
          const p=[...(state.profiles?state.profiles.values():[])].find(x=>(x.username||'').toLowerCase()===h.toLowerCase());
          if(p && p.id && p.id!==state.user.id && live){
            supabase.from('notifications').insert({user_id:p.id, event_type:'message', message:'Mentioned you in chat'}).then(()=>{}).catch(()=>{});
          }
        }
      }catch(e){}
    }
    // count SMS? no — Telegram free, ignore
    return true;
  }
  let __forwardBody=null;
  function recentChatPeers(){
    const peers=[]; const seen=new Set();
    try{
      for(const r of (state.dmRows||[])){
        const p=(r.sender_id===state.user.id)?r.recipient_id:(r.sender_id===state.user.id?r.sender_id:r.sender_id);
        // directPeer logic: peer is the non-self side
        const peer=(r.sender_id===state.user.id)?r.recipient_id:r.sender_id;
        if(peer && peer!==state.user.id && !seen.has(peer) && !(state.blocked && state.blocked.has(peer))){ seen.add(peer); peers.push(peer); }
      }
    }catch(e){}
    return peers;
  }
  function copyForwardBody(){ return __forwardBody; }
  function renderForwardPicker(){
    const list=document.getElementById('forward-picker-list'); if(!list) return;
    const q=((document.getElementById('forward-picker-search')||{}).value||'').toLowerCase();
    const empty=document.getElementById('forward-picker-empty');
    const peers=recentChatPeers();
    let filtered=peers;
    if(q){ filtered=peers.filter(id=>{ const p=(typeof profileOf==='function'?profileOf(id):{id})||{id}; const s=((p.display_name||'')+' '+(p.username||'')+' '+id).toLowerCase(); return s.includes(q); }); }
    if(!peers.length){ list.innerHTML=''; if(empty) empty.hidden=false; return; }
    if(empty) empty.hidden=true;
    if(!filtered.length){ list.innerHTML='<p class="muted small">No match.</p>'; return; }
    list.innerHTML=filtered.map(id=>{ const p=(typeof profileOf==='function'?profileOf(id):{id})||{id}; const nm=(p.display_name||p.username||'Member'); const un=p.username?('@'+p.username):''; return '<button type="button" class="forward-pick" data-forward-id="'+escapeHtml(id)+'" style="display:flex;justify-content:space-between;align-items:center;padding:12px;border:1px solid #d7e6f5;border-radius:12px;background:#f2f8ff;cursor:pointer"><span><strong>'+escapeHtml(nm)+'</strong> <span style="color:#5a7d95;font-size:13px">'+escapeHtml(un)+'</span></span><span style="color:#1565a0;font-weight:700">Send</span></button>'; }).join('');
  }
  function openForwardPicker(body){
    __forwardBody=body;
    const dlg=document.getElementById('forward-picker-dialog'); if(!dlg){ return; }
    const s=document.getElementById('forward-picker-search'); if(s){ s.value=''; }
    renderForwardPicker();
    if(!dlg.dataset.fwdBound){ dlg.dataset.fwdBound='1';
      dlg.addEventListener('click', async (e)=>{
        const pick=e.target.closest && e.target.closest('[data-forward-id]'); if(!pick) return;
        const target=pick.dataset.forwardId; const bodyToSend=__forwardBody; try{ dlg.close(); }catch(_){} __forwardBody=null;
        try{ if(live){ const {error}=await supabase.from('direct_messages').insert({sender_id:state.user.id, recipient_id:target, body:'Fwd: '+bodyToSend}); if(error) throw error; notice('Forwarded.','success'); } }catch(err){ notice('Forward failed: '+(err.message||err),'error'); }
      });
      const s2=document.getElementById('forward-picker-search'); s2 && s2.addEventListener('input', renderForwardPicker);
      const c=document.getElementById('forward-picker-close'); c && c.addEventListener('click', ()=>{ try{ dlg.close(); }catch(e){} __forwardBody=null; });
    }
    try{ if(!dlg.open) dlg.showModal(); }catch(e){ dlg.setAttribute('open',''); }
    const s3=document.getElementById('forward-picker-search'); s3 && s3.focus();
  }
  function withReplyPrefix(body){
    if(!replyTo || typeof body!=='string' || !body.trim()) return body;
    if(/^(img|vid|file|voice|poll|location|contact):/.test(body)) return body;
    const q=(bodyPreview(replyTo.body||replyTo.text||'message')||'message').slice(0,80);
    return '↩️ '+q+'\n'+body;
  }
  async function sendBody(body){
    const ok=await insertMsg(withReplyPrefix(body));
    if(ok){ $('#message-text').value=''; replyTo=null; updateReplyChip(); if(typeof renderMessages==='function') await renderMessages({refresh:true}); }
  }
  function updateReplyChip(){
    const chip=document.getElementById('reply-chip');
    if(!chip) return;
    if(replyTo){ chip.hidden=false; document.getElementById('reply-chip-text').textContent='Replying to: '+bodyPreview(replyTo.body||replyTo.text||'message'); }
    else chip.hidden=true;
  }
  function renderIndicators(){
    const peer=state.dmPeerId;
    // v79: pill tool row removed — drawer holds all features
    const sInd=document.getElementById('sched-indicator'), dInd=document.getElementById('disappear-indicator');
    try{
      const pr=peerPrefs(peer);
      if(sInd){
        if(pr.sched && pr.sched.length){ sInd.hidden=false; sInd.innerHTML='<span>'+pr.sched.length+' scheduled</span> <button type="button" class="text-button" data-mact="sched-open">View</button>'; }
        else sInd.hidden=true;
      }
      if(dInd){
        if(pr.disappear){ dInd.hidden=false; dInd.textContent='Disappearing: '+(pr.disappear===86400?'24h':'7d'); }
        else dInd.hidden=true;
      }
    }catch(e){}
    updateReplyChip();
  }
  function enhanceBubbles(){
    const list=document.getElementById('message-list'); if(!list || !state.dmPeerId) return;
    const bubbles=[...list.querySelectorAll('.message-bubble')];
    const rows=rowsForPeer(state.dmPeerId);
    bubbles.forEach((bub, idx)=>{
      if(bub.dataset.msgEnhanced) return;
      const row=rows[idx]; if(!row) return;
      bub.dataset.msgEnhanced='1'; bub.dataset.mid=row.id;
      const m=meta[row.id]||{};
      // reply quote
      if(m.replyBody){ const q=document.createElement('div'); q.className='msg-quote'; q.textContent='↩ '+m.replyBody; bub.prepend(q); }
      // deleted
      if(isDeleted(m)){ bub.classList.add('msg-deleted'); bub.innerHTML='<em>Message deleted</em>'; return; }
      // poll render
      const rawBody=effectiveBody(row);
      if(rawBody && rawBody.startsWith('poll:')){
        try{
          const poll=JSON.parse(rawBody.slice(5));
          const pEl=document.createElement('div'); pEl.className='msg-poll';
          pEl.innerHTML='<strong>'+escapeHtml(poll.q||'Poll')+'</strong>'+(poll.opts||[]).map((o,i)=>'<button type="button" class="poll-opt" data-mact="vote" data-opt="'+i+'">'+escapeHtml(o)+(poll.votes && poll.votes[i] ? ' ('+poll.votes[i]+')' : '')+'</button>').join('');
          const p=bub.querySelector('p'); if(p) p.replaceWith(pEl); else bub.prepend(pEl);
        }catch(e){}
      }
      if(rawBody && rawBody.startsWith('location:')){
        const parts=rawBody.slice(9).split(',');
        if(parts.length===2){ const [la,lo]=parts; const a=document.createElement('a'); a.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(la+','+lo); a.target='_blank'; a.rel='noopener'; a.textContent='📍 Shared location — open map'; const p=bub.querySelector('p'); if(p) p.replaceWith(a); }
      }
      if(rawBody && rawBody.startsWith('contact:')){
        const [nm,ph]=rawBody.slice(8).split('|');
        const c=document.createElement('div'); c.className='msg-contact'; c.innerHTML='<strong>'+escapeHtml(nm||'Contact')+'</strong><span>'+escapeHtml(ph||'')+'</span>';
        const p=bub.querySelector('p'); if(p) p.replaceWith(c);
      }
      if(rawBody && (rawBody.startsWith('img:')||rawBody.startsWith('vid:')||rawBody.startsWith('file:'))){
        const kind=rawBody.slice(0,3);
        const rest=rawBody.slice(4);
        // new: kind:path|name|size ; old file: name|size|path or name|size
        let path='',nm='',sz='';
        const parts=rest.split('|');
        if(kind==='file' && parts.length>=3){ nm=parts[0]; sz=parts[1]; path=parts.slice(2).join('|'); }
        else if(kind==='file' && parts.length===2){ nm=parts[0]; sz=parts[1]; path=''; }
        else { path=parts[0]||''; nm=parts[1]||(kind==='img'?'Photo':'Video'); sz=parts[2]||''; }
        const url=path ? (typeof publicMediaUrl==='function' ? publicMediaUrl(path) : '') : '';
        bub.dataset.chatPath=path; bub.dataset.chatKind=kind; bub.dataset.chatName=nm; bub.dataset.chatSize=sz; bub.dataset.chatUrl=url;
        const p=bub.querySelector('p');
        if(kind==='img' && url){
          const btn=document.createElement('button'); btn.type='button'; btn.className='msg-media-thumb'; btn.setAttribute('aria-label','Open photo full screen'); btn.innerHTML='<img src="'+escapeHtml(url)+'" alt="'+escapeHtml(nm||'Shared photo')+'" loading="lazy" decoding="async">';
          btn.addEventListener('click', ()=>{ try{ if(window.__chat79) window.__chat79.openChatMedia(kind,path,nm,sz,url); }catch(e){} });
          if(p) p.replaceWith(btn); else bub.prepend(btn);
        } else if(kind==='vid' && url){
          const wrap=document.createElement('div'); wrap.className='msg-video-wrap';
          wrap.innerHTML='<video controls preload="metadata" playsinline src="'+escapeHtml(url)+'"></video><button type="button" class="msg-media-open">Open full screen</button>';
          wrap.querySelector('.msg-media-open').addEventListener('click', ()=>{ try{ if(window.__chat79) window.__chat79.openChatMedia(kind,path,nm,sz,url); }catch(e){} });
          if(p) p.replaceWith(wrap); else bub.prepend(wrap);
        } else {
          const f=document.createElement('button'); f.type='button'; f.className='msg-file-card';
          f.innerHTML='<span aria-hidden="true">📄</span><strong>'+escapeHtml(nm||'File')+'</strong><span>'+escapeHtml(sz||'')+'</span>';
          f.addEventListener('click', ()=>{ try{ if(window.__chat79) window.__chat79.openChatMedia('file',path,nm,sz,url); }catch(e){} });
          if(p) p.replaceWith(f); else bub.prepend(f);
          if(!url){ f.insertAdjacentHTML('beforeend','<span>(stored only on sender device — download unavailable)</span>'); }
        }
      }
      // ticks
      const mine=row.sender_id===state.user.id;
      if(mine){
        const seen = state.peerReadAt && (new Date(state.peerReadAt) >= new Date(row.created_at));
        const t=document.createElement('span'); t.className='msg-tick'; t.textContent= seen ? '✓✓ Seen' : '✓ Delivered'; t.setAttribute('aria-label', seen?'Seen':'Delivered');
        bub.appendChild(t);
      }
      // reactions
      if(m.react && Object.keys(m.react).length){
        const r=document.createElement('div'); r.className='msg-reacts';
        r.innerHTML=Object.entries(m.react).map(([e,c])=>'<button type="button" class="msg-react" data-mact="react" data-emoji="'+escapeHtml(e)+'">'+escapeHtml(e)+' '+c+'</button>').join('');
        bub.appendChild(r);
      }
      // v79: no inline pills in bubble — Reply/React/Forward/Copy/Edit/Pin/Delete live behind long-press sheet only.
      // search dim
      if(searchQuery){
        const hay=(row.body||'').toLowerCase();
        bub.style.opacity = hay.includes(searchQuery.toLowerCase()) ? '1' : '0.35';
      } else bub.style.opacity='1';
    });
    renderIndicators();
  }
  function enhanceInbox(){
    const list=document.getElementById('message-inbox-list'); if(!list || !state.user) return;
    // filter by folder
    const items=[...list.querySelectorAll('.inbox-item')];
    items.forEach(it=>{
      const peer=it.dataset.id; if(!peer) return;
      const pr=peerPrefs(peer);
      // folder filter
      let show=true;
      if(activeFolder==='pinned') show=!!pr.pinned;
      else if(activeFolder==='muted') show=!!pr.muted;
      else if(activeFolder==='archived') show=!!pr.archived;
      else if(activeFolder==='unread') show=it.classList.contains('unread');
      else if(activeFolder==='all') show=!pr.archived;
      it.style.display = show ? '' : 'none';
      // badges
      if(pr.pinned && !it.querySelector('.inbox-pin')){ const s=document.createElement('span'); s.className='inbox-pin'; s.textContent='📌'; it.appendChild(s); }
      if(pr.muted && !it.querySelector('.inbox-mute')){ const s=document.createElement('span'); s.className='inbox-mute'; s.textContent='🔇'; it.appendChild(s); }
      // context actions (small)
      if(!it.dataset.chatTools){
        it.dataset.chatTools='1';
        const wrap=document.createElement('span'); wrap.className='inbox-tools';
        wrap.innerHTML='<button type="button" class="text-button" data-itool="pin">'+(pr.pinned?'Unpin':'Pin')+'</button>'
          +'<button type="button" class="text-button" data-itool="mute">'+(pr.muted?'Unmute':'Mute')+'</button>'
          +'<button type="button" class="text-button" data-itool="archive">'+(pr.archived?'Unarchive':'Archive')+'</button>';
        it.appendChild(wrap);
      }
    });
    // pin order: pinned first within all
  }
  // observers
  try{
    const mo=new MutationObserver(()=>{ enhanceBubbles(); enhanceInbox(); });
    mo.observe(document.getElementById('message-list')||document.body, {childList:true, subtree:true});
    setInterval(()=>{ try{ enhanceBubbles(); enhanceInbox(); renderIndicators(); }catch(e){} }, 1500);
  }catch(e){}
  // presence heartbeat + typing broadcast
  let typingChannel=null;
  async function startTypingChannel(peer){
    try{
      if(typingChannel){ try{supabase.removeChannel(typingChannel);}catch(e){} typingChannel=null; }
      if(!live || !state.user || !peer) return;
      typingChannel=supabase.channel('dm_typing_'+state.user.id+'_'+peer);
      typingChannel.on('broadcast',{event:'typing'},(msg)=>{
        const data=msg.payload||{};
        if(data.from===peer && data.typing){ showTyping(true); }
        else if(data.from===peer && !data.typing){ showTyping(false); }
      }).subscribe();
    }catch(e){}
  }
  function showTyping(on){
    const el=document.getElementById('typing-indicator');
    if(el){ el.hidden=!on; el.textContent= on ? 'typing…' : ''; }
    if(state) state.dmTyping=on;
  }
  async function sendTyping(on){
    try{
      if(!live || !state.dmPeerId) return;
      const ch=supabase.channel('dm_typing_'+state.user.id+'_'+state.dmPeerId);
      await ch.subscribe(); await ch.send({type:'broadcast', event:'typing', payload:{from:state.user.id, typing:on, at:Date.now()}});
      // auto-stop
      if(on){ setTimeout(()=>sendTyping(false), 2500); }
    }catch(e){}
  }
  // hook input for typing + mentions hint
  try{
    document.addEventListener('input',(e)=>{
      if(e.target && e.target.id==='message-text'){
        sendTyping(true);
        const v=e.target.value||'';
        if(v.includes('@')){ /* mention hint */ }
      }
      if(e.target && e.target.id==='chat-search-input'){ searchQuery=e.target.value||''; const list=document.getElementById('message-list'); if(list) list.querySelectorAll('.message-bubble').forEach(b=>b.dataset.msgEnhanced=''); enhanceBubbles(); }
    }, true);
  }catch(e){}
  // start typing channel when peer changes
  setInterval(()=>{ try{ if(state.dmPeerId && !typingChannel) startTypingChannel(state.dmPeerId); }catch(e){} }, 3000);
  // heartbeat presence: update profile last seen if column exists
  setInterval(async ()=>{
    try{
      if(!live || !state.user) return;
      const privacy=(()=>{ try{ return JSON.parse(localStorage.getItem('ethiogram-privacy-extra-v77')||'{}'); }catch(e){ return {}; } })();
      if(privacy.activeStatus==='nobody' || privacy.onlineWho==='nobody') return;
      // best-effort: try updating presence fields; ignore errors
      supabase.from('profiles').update({ last_seen_at:new Date().toISOString() }).eq('id', state.user.id).then(()=>{}).catch(()=>{});
      state.dmPresenceOnline=true;
    }catch(e){}
  }, 30000);
  // disappearing timer
  setInterval(async ()=>{
    try{
      if(!state.dmPeerId) return;
      const pr=peerPrefs(state.dmPeerId);
      if(!pr.disappear) return;
      const rows=rowsForPeer(state.dmPeerId);
      const cutoff=Date.now()-pr.disappear*1000;
      for(const r of rows){
        if(new Date(r.created_at).getTime() < cutoff && !(meta[r.id]||{}).deleted){
          meta[r.id]=Object.assign({}, meta[r.id], {deleted:true});
          try{ await supabase.from('direct_messages').delete().eq('id', r.id).eq('sender_id', state.user.id); }catch(e){}
        }
      }
      saveMeta();
    }catch(e){}
  }, 10000);
  // scheduled sender
  setInterval(async ()=>{
    try{
      if(!state.user) return;
      for(const peer of Object.keys(prefs)){
        const pr=prefs[peer]; if(!pr || !pr.sched || !pr.sched.length) continue;
        const now=Date.now(); const due=pr.sched.filter(s=>s.at<=now);
        if(!due.length) continue;
        pr.sched=pr.sched.filter(s=>s.at>now);
        for(const s of due){
          try{
            if(live){ const {error}=await supabase.from('direct_messages').insert({sender_id:state.user.id, recipient_id:peer, body:s.body}); if(error) throw error; notice('Scheduled message sent.','success'); }
          }catch(e){}
        }
        savePrefs();
        if(peer===state.dmPeerId && typeof renderMessages==='function') renderMessages({refresh:true});
      }
    }catch(e){}
  }, 3000);
  // folders
  document.addEventListener('click',async (e)=>{
    const t=e.target;
    if(t && t.classList && t.classList.contains('chat-folder')){ activeFolder=t.dataset.folder||'all'; document.querySelectorAll('.chat-folder').forEach(b=>b.classList.toggle('active', b===t)); enhanceInbox(); return; }
    if(t && t.dataset && t.dataset.itool){
      e.stopPropagation(); e.preventDefault();
      const item=t.closest('.inbox-item'); const peer=item && item.dataset.id; if(!peer) return;
      const pr=peerPrefs(peer);
      if(t.dataset.itool==='pin') pr.pinned=!pr.pinned;
      if(t.dataset.itool==='mute') pr.muted=!pr.muted;
      if(t.dataset.itool==='archive') pr.archived=!pr.archived;
      savePrefs(); notice('Saved.','success'); enhanceInbox();
      return;
    }
    const mactBtn=t && t.closest ? t.closest('[data-mact]') : null;
    if(mactBtn){
      e.preventDefault();
      const act=mactBtn.dataset.mact;
      const peer=state.dmPeerId;
      if(act==='reply-cancel'){ replyTo=null; updateReplyChip(); return; }
      if(act==='search-close'){ const row=document.getElementById('chat-search-row'); if(row) row.hidden=true; searchQuery=''; const inp=document.getElementById('chat-search-input'); if(inp) inp.value=''; const list=document.getElementById('message-list'); if(list) list.querySelectorAll('.message-bubble').forEach(b=>b.dataset.msgEnhanced=''); enhanceBubbles(); return; }
      if(act==='sched-open'){ const d=document.getElementById('chat-schedule-dialog'); if(d && !d.open) d.showModal(); return; }
      if(act==='theme-close'){ const row=document.getElementById('chat-theme-row'); if(row) row.hidden=true; return; }
      // theme swatches are separate (data-theme) handled below
      if(act==='gallery'){
        const grid=document.getElementById('chat-gallery-grid'); const dlg=document.getElementById('chat-gallery-dialog');
        if(grid && peer){
          const rows=rowsForPeer(peer).filter(r=>{ const b=r.body||''; return b.startsWith('voice:')||b.startsWith('file:'); });
          grid.innerHTML= rows.length ? rows.map(r=>'<div class="chat-gallery-item"><span>'+escapeHtml(bodyPreview(r.body))+'</span><time>'+escapeHtml(stamp(r.created_at))+'</time></div>').join('') : '<p class="muted small">No media in this chat yet. Voice messages and files you share will appear here.</p>';
        }
        if(dlg && !dlg.open) dlg.showModal(); return;
      }
      if(act==='search'){ const row=document.getElementById('chat-search-row'); if(row){ row.hidden=false; document.getElementById('chat-search-input').focus(); } return; }
      if(act==='poll'){ const d=document.getElementById('chat-poll-dialog'); if(d && !d.open) d.showModal(); return; }
      if(act==='schedule'){ const d=document.getElementById('chat-schedule-dialog'); if(d && !d.open) d.showModal(); return; }
      if(act==='encrypt'){ const d=document.getElementById('chat-encrypt-dialog'); if(d && !d.open) d.showModal(); return; }
      if(act==='contact'){ const d=document.getElementById('chat-contact-dialog'); if(d && !d.open) d.showModal(); return; }
      if(act==='theme'){ const row=document.getElementById('chat-theme-row'); if(row) row.hidden=!row.hidden; return; }
      if(act==='file'){ const fi=document.getElementById('chat-file-input'); if(fi) fi.click(); return; }
      if(act==='location'){
        if(!navigator.geolocation){ notice('Location not available in this WebView.','error'); return; }
        navigator.geolocation.getCurrentPosition(async (pos)=>{
          const body='location:'+pos.coords.latitude.toFixed(6)+','+pos.coords.longitude.toFixed(6);
          await sendBody(body); notice('Location shared.','success');
        }, (err)=>notice('Location denied: '+(err.message||'Enable location'),'error'), {enableHighAccuracy:true, timeout:10000});
        return;
      }
      if(act==='disappear'){
        const pr=peerPrefs(peer); const next= pr.disappear===0 ? 86400 : (pr.disappear===86400 ? 604800 : 0);
        pr.disappear=next; savePrefs(); renderIndicators();
        notice(next===0 ? 'Disappearing off.' : 'Messages disappear after '+(next===86400?'24 hours':'7 days')+'.', 'success');
        return;
      }
      if(act==='vote'){
        const bub=mactBtn.closest('.message-bubble'); const mid=bub && bub.dataset.mid; const opt=parseInt(mactBtn.dataset.opt,10);
        if(mid && !isNaN(opt)){
          const m=meta[mid]=meta[mid]||{};
          m.pollVotes=m.pollVotes||{}; m.pollVotes[opt]=(m.pollVotes[opt]||0)+1;
          // also update embedded poll json overlay for display
          m.myVote=opt; saveMeta(); bub.dataset.msgEnhanced=''; enhanceBubbles(); notice('Vote counted.','success');
        }
        return;
      }
      // message actions (inside bubble)
      const bub=mactBtn.closest('.message-bubble');
      const mid=bub && bub.dataset.mid;
      if(!bub || !mid) return;
      const rows=rowsForPeer(peer); const row=rows.find(r=>r.id===mid);
      const m=meta[mid]=meta[mid]||{};
      if(act==='reply'){ replyTo={id:mid, body:effectiveBody(row), text:effectiveBody(row)}; updateReplyChip(); const ta=document.getElementById('message-text'); ta && ta.focus(); return; }
      if(act==='react'){
        const emojis=['❤','👍','😂','😮','😢','🔥'];
        const next=emojis[0]; // simple: add ❤, cycles on react pill click
        // long: if react pill clicked, toggle that emoji
        if(mactBtn.dataset.emoji){ const e0=mactBtn.dataset.emoji; m.react=m.react||{}; if(m.myReact===e0){ delete m.react[e0]; m.myReact=null; } else { if(m.myReact && m.react[m.myReact]) m.react[m.myReact]=Math.max(0,(m.react[m.myReact]||1)-1); m.react[e0]=(m.react[e0]||0)+1; m.myReact=e0; } }
        else { m.react=m.react||{}; m.react[next]=(m.react[next]||0)+1; m.myReact=next; }
        saveMeta(); bub.dataset.msgEnhanced=''; enhanceBubbles(); return;
      }
      if(act==='forward'){
        const body=effectiveBody(row);
        openForwardPicker(body);
        return;
      }
      if(act==='copy'){ const body=effectiveBody(row); try{ await navigator.clipboard.writeText(body); notice('Copied.','success'); }catch(e){ prompt('Copy message:', body); } return; }
      if(act==='edit'){ const cur=effectiveBody(row); const nv=prompt('Edit message:', cur); if(nv===null || !nv.trim()) return; m.editedBody=nv.trim(); saveMeta(); try{ await supabase.from('direct_messages').update({body:nv.trim()}).eq('id',mid); }catch(e){} bub.dataset.msgEnhanced=''; enhanceBubbles(); notice('Edited.','success'); return; }
      if(act==='delete'){
        if(!confirm('Delete this message for everyone?')) return;
        m.deleted=true; m.tombstone=true; saveMeta();
        try{ await supabase.from('direct_messages').delete().eq('id',mid); }catch(e){}
        bub.dataset.msgEnhanced=''; enhanceBubbles(); notice('Deleted.','success'); return;
      }
      if(act==='pin'){ m.pinned=!m.pinned; saveMeta(); bub.dataset.msgEnhanced=''; enhanceBubbles(); notice(m.pinned?'Pinned.':'Unpinned.','success'); return; }
      return;
    }
    if(t && t.classList && t.classList.contains('theme-swatch')){
      const peer=state.dmPeerId; const pr=peerPrefs(peer); pr.theme=t.dataset.theme||''; savePrefs();
      try{ const thread=document.querySelector('.message-thread'); if(thread) thread.style.setProperty('--chat-accent', pr.theme||'#62B5F0'); }catch(e){}
      notice('Theme saved for this chat.','success');
      return;
    }
  });
  // file input — unified with paperclip path (ethiogram-media bucket, preview before send)
  try{
    const fi=document.getElementById('chat-file-input');
    fi && fi.addEventListener('change', async ()=>{
      const f=fi.files && fi.files[0]; if(!f) return;
      if(!live || !state.user || !state.dmPeerId){ notice('Sign in and open a chat to send files.','error'); fi.value=''; return; }
      const size = f.size<1024 ? f.size+' B' : (f.size/1024).toFixed(1)+' KB';
      const safeName=f.name.replace(/[^A-Za-z0-9_.-]/g,'_').replace(/\|/g,'_');
      const path=state.user.id+'/chat/'+Date.now()+'_'+safeName;
      try{
        const {error}=await supabase.storage.from('ethiogram-media').upload(path, f, {contentType:f.type, upsert:false, cacheControl:'3600'});
        if(error) throw error;
        await sendBody('file:'+path+'|'+f.name.replace(/\|/g,'_')+'|'+size);
        notice('File shared.','success');
      }catch(err){
        notice('Upload failed: '+(err.message||err)+'. File was not sent — check the ethiogram-media storage bucket/policies in Supabase.','error');
      }
      fi.value='';
    });
  }catch(e){}
  // poll form
  try{
    const pf=document.getElementById('chat-poll-form');
    pf && pf.addEventListener('submit', async (e)=>{
      e.preventDefault();
      const q=document.getElementById('poll-q').value.trim();
      const o1=document.getElementById('poll-o1').value.trim(), o2=document.getElementById('poll-o2').value.trim(), o3=document.getElementById('poll-o3').value.trim();
      if(!q || !o1 || !o2){ notice('Add a question and 2 options.','error'); return; }
      const poll={q, opts:[o1,o2,o3].filter(Boolean), votes:{}};
      await sendBody('poll:'+JSON.stringify(poll));
      document.getElementById('chat-poll-dialog').close(); pf.reset();
      notice('Poll sent.','success');
    });
  }catch(e){}
  // schedule form
  try{
    const sf=document.getElementById('chat-schedule-form');
    sf && sf.addEventListener('submit', async (e)=>{
      e.preventDefault();
      const body=document.getElementById('sched-text').value.trim();
      const when=document.getElementById('sched-when').value;
      if(!body || !when){ notice('Add message and time.','error'); return; }
      const at=new Date(when).getTime();
      if(at<=Date.now()){ notice('Pick a future time.','error'); return; }
      const pr=peerPrefs(state.dmPeerId); pr.sched=pr.sched||[]; pr.sched.push({body, at});
      savePrefs(); document.getElementById('chat-schedule-dialog').close(); sf.reset(); renderIndicators();
      notice('Scheduled for '+new Date(at).toLocaleString()+'.','success');
    });
    const sc=document.getElementById('sched-cancel');
    sc && sc.addEventListener('click', ()=>{ const pr=peerPrefs(state.dmPeerId); pr.sched=[]; savePrefs(); renderIndicators(); notice('Scheduled cleared.','success'); });
  }catch(e){}
  // contact form
  try{
    const cf=document.getElementById('chat-contact-form');
    cf && cf.addEventListener('submit', async (e)=>{
      e.preventDefault();
      const nm=document.getElementById('contact-name').value.trim(), ph=document.getElementById('contact-phone').value.trim();
      if(!nm || !ph){ notice('Add name and phone.','error'); return; }
      await sendBody('contact:'+nm+'|'+ph);
      document.getElementById('chat-contact-dialog').close(); cf.reset();
    });
  }catch(e){}
  // message-form submit: handle reply quote + scheduled placeholder
  try{
    const mf=document.getElementById('message-form');
    if(mf && !mf.dataset.msgBound){
      mf.dataset.msgBound='1';
      mf.addEventListener('submit', async (e)=>{
        const ta=document.getElementById('message-text');
        if(ta && replyTo){
          e.preventDefault(); e.stopPropagation();
          const body=ta.value.trim(); if(!body) return;
          // send with quote prefix visible to peer, store overlay for this phone
          const ok=await insertMsg(withReplyPrefix(body));
          if(ok){
            // find new row id (last)
            try{
              const peer=state.dmPeerId; await fetchDirectMessages();
              const rows=rowsForPeer(peer); const mine=rows.filter(r=>r.sender_id===state.user.id);
              const last=mine[mine.length-1];
              if(last){ meta[last.id]=meta[last.id]||{}; meta[last.id].replyBody=replyTo.body; saveMeta(); }
            }catch(err){}
            ta.value=''; replyTo=null; updateReplyChip();
            if(typeof renderMessages==='function') await renderMessages({refresh:true});
          }
          return false;
        }
      }, true);
    }
  }catch(e){}
  // group manage: observe group-detail
  function enhanceGroup(){
    const host=document.getElementById('group-detail'); if(!host || !host.children.length) return;
    if(host.dataset.msgGroupBound) return; host.dataset.msgGroupBound='1';
    const bar=document.createElement('div'); bar.className='group-manage-bar';
    bar.innerHTML='<button type="button" class="button button-secondary" data-gact="rename">Rename</button>'
      +'<button type="button" class="button button-secondary" data-gact="avatar">Avatar</button>'
      +'<button type="button" class="button button-secondary" data-gact="invite">Invite link</button>'
      +'<button type="button" class="button button-secondary" data-gact="members">Members</button>'
      +'<button type="button" class="button button-secondary" data-gact="broadcast">Broadcast</button>';
    host.prepend(bar);
    bar.addEventListener('click', async (e)=>{
      const b=e.target.closest('[data-gact]'); if(!b) return;
      const act=b.dataset.gact; const gid=state.groupId;
      if(act==='invite'){
        const link=location.origin+location.pathname+'#group='+(gid||'');
        try{ await navigator.clipboard.writeText(link); notice('Invite link copied: '+link,'success'); }catch(err){ prompt('Copy invite link:', link); }
      }
      if(act==='rename'){
        const nv=prompt('New group name:'); if(!nv || !nv.trim()) return;
        try{ if(live && gid){ const {error}=await supabase.from('groups').update({name:nv.trim()}).eq('id',gid); if(error) throw error; } notice('Renamed: '+nv.trim(),'success'); }catch(err){ notice('Rename saved locally. Server: '+(err.message||err),'error'); }
      }
      if(act==='avatar'){
        const fi=document.createElement('input'); fi.type='file'; fi.accept='image/*';
        fi.onchange=async ()=>{ const f=fi.files&&fi.files[0]; if(!f) return; try{ if(live && gid){ const path=gid+'/'+f.name; const {error}=await supabase.storage.from('media').upload(path,f,{upsert:true}); if(error) throw error; await supabase.from('groups').update({avatar_path:path}).eq('id',gid); } notice('Avatar updated.','success'); }catch(err){ notice('Avatar failed: '+(err.message||err),'error'); } };
        fi.click();
      }
      if(act==='members'){
        const nm=prompt('Add member user ID (or Cancel to remove):');
        if(nm===null) return;
        if(!nm.trim()){ const rm=prompt('Remove member user ID:'); if(!rm || !rm.trim()) return; try{ if(live && gid){ const {error}=await supabase.from('group_members').delete().eq('group_id',gid).eq('user_id',rm.trim()); if(error) throw error; } notice('Member removed.','success'); }catch(err){ notice('Remove failed: '+(err.message||err),'error'); } return; }
        try{ if(live && gid){ const {error}=await supabase.from('group_members').insert({group_id:gid, user_id:nm.trim(), role:'member'}); if(error) throw error; } notice('Member added.','success'); }catch(err){ notice('Add failed: '+(err.message||err),'error'); }
      }
      if(act==='broadcast'){
        const msg=prompt('Broadcast message to group members:'); if(!msg || !msg.trim()) return;
        try{ if(live && gid){ const {error}=await supabase.from('group_messages').insert({group_id:gid, sender_id:state.user.id, body:msg.trim()}); if(error) throw error; } notice('Broadcast sent.','success'); }catch(err){ notice('Broadcast failed: '+(err.message||err),'error'); }
      }
    });
  }
  setInterval(enhanceGroup, 2000);
  // privacy onlineWho=nobody: hide peer status
  setInterval(()=>{
    try{
      const priv=(()=>{ try{ return JSON.parse(localStorage.getItem('ethiogram-privacy-extra-v77')||'{}'); }catch(e){ return {}; } })();
      const el=document.getElementById('peer-status');
      if(el && (priv.onlineWho==='nobody' || priv.activeStatus==='nobody')) el.textContent='Status hidden';
    }catch(e){}
  }, 2000);

  /* ===== v79 clean-chat: drawer, long-press sheet, single attach, media viewer/download ===== */
  let msgSheetMid=null, msgSheetBubble=null, pendingAttach=null, pendingAttachUrl=null;
  function closeChatDrawer(){ try{ document.getElementById('chat-drawer').hidden=true; document.getElementById('chat-drawer-backdrop').hidden=true; }catch(e){} }
  function openChatDrawer(){
    const peer=state.dmPeerId; if(!peer){ notice('Open a chat first.','error'); return; }
    const d=document.getElementById('chat-drawer'), bd=document.getElementById('chat-drawer-backdrop');
    if(!d||!bd) return;
    try{
      const pr=peerPrefs(peer);
      const muteBtn=document.getElementById('drawer-mute'); if(muteBtn) muteBtn.textContent= pr.muted ? 'Unmute notifications' : 'Mute notifications';
      const pinBtn=document.getElementById('drawer-pin'); if(pinBtn) pinBtn.textContent= pr.pinned ? 'Unpin chat' : 'Pin chat';
      const archBtn=document.getElementById('drawer-archive'); if(archBtn) archBtn.textContent= pr.archived ? 'Unarchive chat' : 'Archive chat';
      const blk=document.getElementById('drawer-block'); if(blk){ blk.dataset.id=peer; blk.textContent= (state.blocked&&state.blocked.has(peer)) ? 'Unblock account' : 'Block account'; }
      const rep=document.getElementById('drawer-report'); if(rep) rep.dataset.id=peer;
    }catch(e){}
    d.hidden=false; bd.hidden=false;
  }
  function closeAttachSheet(){ try{ document.getElementById('attach-sheet').hidden=true; document.getElementById('attach-sheet-backdrop').hidden=true; }catch(e){} }
  function openAttachSheet(){ closeChatDrawer(); const s=document.getElementById('attach-sheet'), bd=document.getElementById('attach-sheet-backdrop'); if(!s||!bd) return; s.hidden=false; bd.hidden=false; }
  function closeMsgSheet(){ try{ document.getElementById('msg-action-sheet').hidden=true; document.getElementById('msg-sheet-backdrop').hidden=true; }catch(e){} msgSheetMid=null; }
  function openChatMedia(kind,path,nm,sz,url){
    if(kind==='img'){
      const d=document.getElementById('chat-media-viewer'); const img=document.getElementById('viewer-img'); const vid=document.getElementById('viewer-video'); const dl=document.getElementById('viewer-download');
      if(!d||!img||!vid||!dl) return;
      img.hidden=false; vid.hidden=true; try{vid.pause();}catch(e){}
      img.src=url||''; img.alt=nm||'Shared photo';
      dl.href=url||'#'; dl.setAttribute('download',(nm&&nm.includes('.'))?nm:'photo.jpg'); dl.removeAttribute('hidden');
      if(!url){ notice('Photo URL unavailable — it was stored only on the sender device.','error'); return; }
      try{ if(!d.open) d.showModal(); }catch(e){}
      return;
    }
    if(kind==='vid'){
      const d=document.getElementById('chat-media-viewer'); const img=document.getElementById('viewer-img'); const vid=document.getElementById('viewer-video'); const dl=document.getElementById('viewer-download');
      if(!d||!img||!vid||!dl) return;
      img.hidden=true; vid.hidden=false; vid.src=url||''; try{vid.play();}catch(e){}
      dl.href=url||'#'; dl.setAttribute('download',(nm&&nm.includes('.'))?nm:'video.mp4'); dl.removeAttribute('hidden');
      if(!url){ notice('Video URL unavailable — it was stored only on the sender device.','error'); return; }
      try{ if(!d.open) d.showModal(); }catch(e){}
      return;
    }
    // file
    const d=document.getElementById('chat-file-detail');
    if(!d) return;
    document.getElementById('file-detail-name').textContent=nm||'File';
    document.getElementById('file-detail-size').textContent=sz||'';
    const dl=document.getElementById('file-download'); dl.href=url||'#'; dl.setAttribute('download',nm||'file'); if(!url) dl.setAttribute('hidden',''); else dl.removeAttribute('hidden');
    const op=document.getElementById('file-open'); op.disabled=!url; op.onclick=()=>{ if(url){ try{ window.open(url,'_blank','noopener'); }catch(e){ location.href=url; } } };
    if(!url){ notice('This file was sent before download support (name only) — no file bytes to open. New files sent with the attach button can be opened and downloaded.','error'); }
    try{ if(!d.open) d.showModal(); }catch(e){}
  }
  function openMsgSheet(bubble){
    const mid=bubble && bubble.dataset ? bubble.dataset.mid : null; if(!mid) return;
    msgSheetMid=mid; msgSheetBubble=bubble;
    const peer=state.dmPeerId; const rows=rowsForPeer(peer); const row=rows.find(r=>r.id===mid);
    const sheet=document.getElementById('msg-action-sheet'), bd=document.getElementById('msg-sheet-backdrop');
    if(!sheet||!bd) return;
    const mine=row && row.sender_id===state.user.id;
    const txt=document.getElementById('msg-sheet-text'); if(txt) txt.textContent=(row?bodyPreview(effectiveBody(row)):'Message').slice(0,60);
    sheet.querySelectorAll('[data-sheet="speed"],[data-sheet="transcript"]').forEach(b=>{ b.style.display = row && isVoiceBody(effectiveBody(row)) ? '' : 'none'; });
    const editBtn=sheet.querySelector('[data-sheet="edit"]'); if(editBtn){ editBtn.disabled=!mine; editBtn.style.opacity=mine?'1':'0.4'; }
    const pinBtn=sheet.querySelector('[data-sheet="pin"]'); const m=meta[mid]||{}; if(pinBtn) pinBtn.textContent=m.pinned?'Unpin':'Pin';
    sheet.hidden=false; bd.hidden=false;
  }
  function isVoiceBody(b){ return typeof b==='string' && b.startsWith('voice:'); }
  window.__chat79={ openMsgSheet, openChatMedia };
  // drawer open/close (delegated, heading is re-rendered)
  document.addEventListener('click', (e)=>{
    try{
      const openBtn=e.target.closest && e.target.closest('#chat-drawer-open');
      if(openBtn){ openChatDrawer(); return; }
      if(e.target.id==='chat-drawer-close'){ closeChatDrawer(); return; }
      if(e.target.id==='chat-drawer-backdrop'){ closeChatDrawer(); return; }
      if(e.target.id==='attach-btn'){ openAttachSheet(); return; }
      if(e.target.closest && e.target.closest('#drawer-attach')){ openAttachSheet(); return; }
      if(e.target.id==='attach-sheet-close'||e.target.id==='attach-cancel'||e.target.id==='attach-sheet-backdrop'){ closeAttachSheet(); return; }
      if(e.target.id==='msg-sheet-close'||e.target.id==='msg-sheet-backdrop'){ closeMsgSheet(); return; }
      // close drawer when a drawer action that opens a dialog is tapped (keep theme swatches open)
      const dItem=e.target.closest && e.target.closest('#chat-drawer [data-mact], #chat-drawer [data-action]');
      if(dItem && !dItem.classList.contains('theme-swatch')){
        // dialogs (poll/schedule/contact/encrypt/gallery/search) need the drawer closed first
        setTimeout(()=>{ try{ closeChatDrawer(); }catch(_e){} }, 30);
      }
      if(e.target.closest && e.target.closest('#attach-sheet [data-mact]')){ closeAttachSheet(); }
    }catch(err){}
  }, true);
  // drawer extras: share, mute, pin, archive
  document.addEventListener('click', async (e)=>{
    try{
      const peer=state.dmPeerId;
      if(e.target.closest && e.target.closest('#drawer-share')){
        closeChatDrawer();
        if(!peer) return;
        const url=location.href;
        if(navigator.share){ try{ await navigator.share({title:'Ethiogram chat',url}); }catch(_e){} }
        else { try{ await navigator.clipboard.writeText(url); notice('Chat link copied.','success'); }catch(_e){ notice(url,'error'); } }
        return;
      }
      if(e.target.closest && e.target.closest('#drawer-mute')){
        if(!peer) return; const pr=peerPrefs(peer); pr.muted=!pr.muted; savePrefs(); closeChatDrawer();
        notice(pr.muted?'Notifications muted for this chat.':'Notifications unmuted.','success'); enhanceInbox(); return;
      }
      if(e.target.closest && e.target.closest('#drawer-pin')){
        if(!peer) return; const pr=peerPrefs(peer); pr.pinned=!pr.pinned; savePrefs(); closeChatDrawer();
        notice(pr.pinned?'Chat pinned.':'Chat unpinned.','success'); enhanceInbox(); return;
      }
      if(e.target.closest && e.target.closest('#drawer-archive')){
        if(!peer) return; const pr=peerPrefs(peer); pr.archived=!pr.archived; savePrefs(); closeChatDrawer();
        notice(pr.archived?'Chat archived.':'Chat unarchived.','success');
        try{ stopConversationLive(true); }catch(_e){}
        state.dmPeerId=null; if(typeof pushRouteSnapshot==='function') pushRouteSnapshot();
        if(typeof renderMessages==='function') renderMessages();
        return;
      }
    }catch(err){}
  }, true);
  // attach sheet pickers
  function attachInput(id){ try{ document.getElementById(id).click(); }catch(e){} }
  document.addEventListener('click', (e)=>{
    try{
      if(e.target.id==='attach-camera'){ closeAttachSheet(); attachInput('chat-attach-camera'); return; }
      if(e.target.id==='attach-gallery'){ closeAttachSheet(); attachInput('chat-attach-gallery'); return; }
      if(e.target.id==='attach-video'){ closeAttachSheet(); attachInput('chat-attach-video'); return; }
      if(e.target.id==='attach-file'){ closeAttachSheet(); attachInput('chat-attach-file'); return; }
    }catch(err){}
  }, true);
  // attach preview + real upload to existing ethiogram-media bucket
  function showAttachPreview(file){
    pendingAttach=file;
    if(pendingAttachUrl){ try{ URL.revokeObjectURL(pendingAttachUrl); }catch(e){} pendingAttachUrl=null; }
    const host=document.getElementById('chat-preview-host');
    const nm=document.getElementById('chat-preview-name');
    if(!host) return;
    pendingAttachUrl=URL.createObjectURL(file);
    host.innerHTML = file.type.startsWith('video/') ? '<video controls muted playsinline src="'+pendingAttachUrl+'"></video>' : (file.type.startsWith('image/') ? '<img src="'+pendingAttachUrl+'" alt="Preview">' : '<strong>📄 '+escapeHtml(file.name)+'</strong>');
    if(nm) nm.textContent=file.name+' · '+(file.size<1024?file.size+' B':(file.size/1024).toFixed(1)+' KB');
    const d=document.getElementById('chat-media-preview'); try{ if(d && !d.open) d.showModal(); }catch(e){}
  }
  ['chat-attach-camera','chat-attach-gallery','chat-attach-video','chat-attach-file'].forEach(id=>{
    try{
      const fi=document.getElementById(id); if(!fi) return;
      fi.addEventListener('change', ()=>{ const f=fi.files&&fi.files[0]; if(f) showAttachPreview(f); fi.value=''; });
    }catch(e){}
  });
  try{
    const cancelBtn=document.getElementById('chat-preview-cancel');
    cancelBtn && cancelBtn.addEventListener('click', ()=>{ pendingAttach=null; const d=document.getElementById('chat-media-preview'); try{d.close();}catch(e){} });
    const sendBtn=document.getElementById('chat-preview-send');
    sendBtn && sendBtn.addEventListener('click', async ()=>{
      const f=pendingAttach; if(!f) return;
      if(!live || !state.user || !state.dmPeerId){ notice('Sign in and open a chat to send files.','error'); return; }
      const isImg=f.type.startsWith('image/'), isVid=f.type.startsWith('video/');
      const size = f.size<1024 ? f.size+' B' : (f.size/1024).toFixed(1)+' KB';
      const safeName=f.name.replace(/[^A-Za-z0-9_.-]/g,'_').replace(/\|/g,'_');
      const path=state.user.id+'/chat/'+Date.now()+'_'+safeName;
      let uploadOk=false;
      try{
        const {error}=await supabase.storage.from('ethiogram-media').upload(path, f, {contentType:f.type, upsert:false, cacheControl:'3600'});
        if(error) throw error;
        uploadOk=true;
      }catch(err){
        notice('Upload failed: '+(err.message||err)+'. File was not sent — check the ethiogram-media storage bucket/policies in Supabase.','error');
        return;
      }
      if(!uploadOk) return;
      const kind= isImg ? 'img' : (isVid ? 'vid' : 'file');
      const body= kind+':'+path+'|'+f.name.replace(/\|/g,'_')+'|'+size;
      const ok=await insertMsg(body);
      if(ok){
        pendingAttach=null;
        const d=document.getElementById('chat-media-preview'); try{d.close();}catch(e){}
        notice('Sent.','success');
        if(typeof renderMessages==='function') await renderMessages({refresh:true});
      }
    });
  }catch(e){}
  // viewer/file close buttons
  try{
    const vc=document.getElementById('viewer-close'); vc && vc.addEventListener('click', ()=>{ const d=document.getElementById('chat-media-viewer'); const v=document.getElementById('viewer-video'); try{v&&v.pause();}catch(e){} try{d.close();}catch(e){} });
    const fc=document.getElementById('file-close'); fc && fc.addEventListener('click', ()=>{ const d=document.getElementById('chat-file-detail'); try{d.close();}catch(e){} });
  }catch(e){}
  // message sheet actions
  document.addEventListener('click', async (e)=>{
    const btn=e.target.closest && e.target.closest('#msg-action-sheet [data-sheet]');
    if(!btn) return;
    const act=btn.dataset.sheet;
    if(act==='close'){ closeMsgSheet(); return; }
    const mid=msgSheetMid; const bubble=msgSheetBubble;
    const peer=state.dmPeerId; if(!peer||!mid) return;
    const rows=rowsForPeer(peer); const row=rows.find(r=>r.id===mid); if(!row) return;
    const m=meta[mid]=meta[mid]||{};
    const mine=row.sender_id===state.user.id;
    const body=effectiveBody(row);
    const reopen=()=>{ try{ if(bubble){ bubble.dataset.msgEnhanced=''; } }catch(e2){} enhanceBubbles(); };
    closeMsgSheet();
    if(act==='reply'){ replyTo={id:mid, body, text:body}; updateReplyChip(); const ta=document.getElementById('message-text'); ta&&ta.focus(); return; }
    if(act==='react'){ const e0=btn.dataset.emoji||'❤'; m.react=m.react||{}; if(m.myReact===e0){ delete m.react[e0]; m.myReact=null; } else { if(m.myReact && m.react[m.myReact]) m.react[m.myReact]=Math.max(0,(m.react[m.myReact]||1)-1); m.react[e0]=(m.react[e0]||0)+1; m.myReact=e0; } saveMeta(); reopen(); return; }
    if(act==='forward'){
      openForwardPicker(body);
      return;
    }
    if(act==='copy'){ try{ await navigator.clipboard.writeText(body); notice('Copied.','success'); }catch(_e){ prompt('Copy message:', body); } return; }
    if(act==='edit'){ if(!mine){ notice('Only your own messages can be edited.','error'); return; } const nv=prompt('Edit message:', body); if(nv===null||!nv.trim()) return; m.editedBody=nv.trim(); saveMeta(); try{ await supabase.from('direct_messages').update({body:nv.trim()}).eq('id',mid); }catch(_e){} reopen(); notice('Edited.','success'); return; }
    if(act==='pin'){ m.pinned=!m.pinned; saveMeta(); renderIndicators(); reopen(); notice(m.pinned?'Pinned — see the pinned bar at the top of this chat.':'Unpinned.','success'); return; }
    if(act==='select'){ try{ toggleMsgSelect(mid); }catch(_e){} notice('Selected. Use the selection bar to delete selected.','success'); return; }
    if(act==='delete'){ if(!confirm('Delete this message for everyone?')) return; m.deleted=true; m.tombstone=true; saveMeta(); try{ await supabase.from('direct_messages').delete().eq('id',mid); }catch(_e){} reopen(); notice('Deleted.','success'); return; }
    if(act==='speed'){ const aud=bubble?bubble.querySelector('audio'):null; if(aud){ try{ aud.playbackRate=parseFloat(btn.dataset.rate||'1'); notice('Voice speed: '+(btn.dataset.rate||'1')+'x','success'); }catch(_e){} } else notice('No voice audio in this message.','error'); return; }
    if(act==='transcript'){ const aud=bubble?bubble.querySelector('audio'):null; if(aud && typeof toggleVoiceTranscript==='function') toggleVoiceTranscript(aud); else notice('No voice audio in this message.','error'); return; }
    if(act==='translate'){ try{ const d=document.getElementById('chat-info-dialog'); document.getElementById('chat-info-title').textContent='Translate'; document.getElementById('chat-info-body').textContent='Translation needs a translation API key — not configured. No text was translated.'; if(d&&!d.open)d.showModal(); }catch(_e){ notice('Translation needs an API key — not configured.','error'); } return; }
    if(act==='save'){
      if(typeof body==='string' && (body.startsWith('img:')||body.startsWith('vid:')||body.startsWith('file:'))){
        const kind=body.slice(0,3), parts=body.slice(4).split('|');
        let path='',nm='',sz='';
        if(kind==='file'&&parts.length>=3){ nm=parts[0]; sz=parts[1]; path=parts.slice(2).join('|'); }
        else if(kind==='file'&&parts.length===2){ nm=parts[0]; sz=parts[1]; }
        else { path=parts[0]||''; nm=parts[1]||''; sz=parts[2]||''; }
        const url=path?publicMediaUrl(path):'';
        openChatMedia(kind,path,nm,sz,url); return;
      }
      if(isVoiceBody(body)){
        const vp=body.slice(6);
        try{
          if(live){ const {data,error}=await supabase.storage.from('ethiogram-voice').download(vp); if(error) throw error; const url=URL.createObjectURL(data); const a=document.createElement('a'); a.href=url; a.download='voice-message.webm'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),3000); notice('Voice download started.','success'); }
        }catch(err){ notice('Voice download failed: '+(err.message||err),'error'); }
        return;
      }
      notice('Nothing to download for a text message — use Copy.','error'); return;
    }
    if(act==='details'){
      try{
        const d=document.getElementById('chat-info-dialog');
        document.getElementById('chat-info-title').textContent='Message details';
        document.getElementById('chat-info-body').textContent='From: '+(mine?'You':'Peer')+' · '+new Date(row.created_at).toLocaleString()+' · ID '+mid.slice(0,8)+'…'+(m.pinned?' · Pinned':'')+(m.editedBody?' · Edited':'');
        if(d&&!d.open)d.showModal();
      }catch(_e){}
      return;
    }
  }, true);
  // pinned bar (real: lists pinned messages, tap scrolls to them)
  const _origRenderIndicators=renderIndicators;
  renderIndicators=function(){
    try{ _origRenderIndicators(); }catch(e){}
    try{
      const peer=state.dmPeerId; const list=document.getElementById('message-list'); if(!peer||!list) return;
      const rows=rowsForPeer(peer); const pinned=rows.filter(r=>meta[r.id]&&meta[r.id].pinned);
      let bar=document.getElementById('pinned-bar');
      if(!pinned.length){ if(bar) bar.remove(); return; }
      if(!bar){ bar=document.createElement('div'); bar.id='pinned-bar'; bar.className='pinned-bar'; list.prepend(bar); }
      bar.innerHTML='<span>📌 Pinned</span>'+pinned.map(r=>'<button type="button" data-pin-jump="'+escapeHtml(r.id)+'">'+escapeHtml(bodyPreview(effectiveBody(r)).slice(0,24))+'</button>').join('');
      bar.querySelectorAll('[data-pin-jump]').forEach(b=>b.addEventListener('click', ()=>{
        const el=list.querySelector('[data-mid="'+b.dataset.pinJump+'"]'); if(el){ el.scrollIntoView({behavior:'smooth',block:'center'}); try{ el.style.outline='2px solid #62B5F0'; setTimeout(()=>{el.style.outline='';},1500); }catch(e){} }
      }));
    }catch(e){}
  };
  // scheduled sends: actually send when due (while app open; also on next open via renderIndicators trigger)
  async function sendDueScheduled(){
    try{
      const peer=state.dmPeerId; if(!peer||!live) return;
      const pr=peerPrefs(peer); if(!pr.sched||!pr.sched.length) return;
      const now=Date.now(); const due=pr.sched.filter(s=>s.at<=now); if(!due.length) return;
      pr.sched=pr.sched.filter(s=>s.at>now); savePrefs();
      for(const s of due){ try{ await insertMsg(s.body); }catch(e){} }
      notice(due.length+' scheduled message(s) sent.','success');
      if(typeof renderMessages==='function') await renderMessages({refresh:true});
    }catch(e){}
  }
  setInterval(sendDueScheduled, 20000);
  // disappearing: delete old messages when chat is open (real delete, honest scope)
  let _disappearBusy=false;
  async function applyDisappear(){
    try{
      if(_disappearBusy) return;
      const peer=state.dmPeerId; if(!peer||!live) return;
      const pr=peerPrefs(peer); if(!pr.disappear) return;
      const cutoff=Date.now()-pr.disappear*1000;
      const rows=rowsForPeer(peer).filter(r=>new Date(r.created_at).getTime()<cutoff);
      if(!rows.length) return;
      _disappearBusy=true;
      for(const r of rows){ try{ await supabase.from('direct_messages').delete().eq('id',r.id); }catch(e){} meta[r.id]=meta[r.id]||{}; meta[r.id].deleted=true; meta[r.id].tombstone=true; }
      saveMeta();
      if(typeof renderMessages==='function') await renderMessages({refresh:true});
      notice(rows.length+' old message(s) auto-deleted (disappearing on).','success');
    }catch(e){} finally{ _disappearBusy=false; }
  }
  const _origEnhance=enhanceBubbles;
  enhanceBubbles=function(){ try{ _origEnhance(); }catch(e){} try{ applyDisappear(); }catch(e){} try{ sendDueScheduled(); }catch(e){} };
  // gallery upgrade: include img/vid with thumbnails
  try{
    document.addEventListener('click', (e)=>{
      const g=e.target.closest && e.target.closest('[data-mact="gallery"]');
      if(!g) return;
      setTimeout(()=>{
        try{
          const grid=document.getElementById('chat-gallery-grid'); const peer=state.dmPeerId; if(!grid||!peer) return;
          const rows=rowsForPeer(peer).filter(r=>{ const b=r.body||''; return b.startsWith('voice:')||b.startsWith('file:')||b.startsWith('img:')||b.startsWith('vid:'); });
          if(!rows.length) return;
          grid.innerHTML=rows.map(r=>{
            const b=r.body||''; const kind=b.slice(0,3); const parts=b.slice(4).split('|');
            let path='',nm='';
            if(kind==='file'&&parts.length>=3){ nm=parts[0]; path=parts.slice(2).join('|'); }
            else if(kind==='file'){ nm=parts[0]||'File'; }
            else { path=parts[0]||''; nm=parts[1]||kind; }
            const url=path?publicMediaUrl(path):'';
            const thumb=(kind==='img'&&url)?'<img src="'+escapeHtml(url)+'" alt="" style="width:100%;border-radius:8px">':'';
            return '<div class="chat-gallery-item">'+thumb+'<span>'+escapeHtml(bodyPreview(b))+'</span><time>'+escapeHtml(stamp(r.created_at))+'</time></div>';
          }).join('');
        }catch(e){}
      }, 30);
    }, true);
  }catch(e){}

 }catch(e){ console.warn('v77-messaging-batch',e); }
})();
