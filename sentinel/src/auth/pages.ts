// The three small pages the OAuth flow needs: sign in, pick a company, allow the app. Plain HTML and a few
// lines of script that call Better Auth's own endpoints; the signed OAuth request travels in the query string.
const shell = (title: string, body: string, script: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Sentinel</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:26rem;margin:4rem auto;padding:0 1rem;color:#1b1f24}
h1{font-size:1.4rem}label{display:block;margin:.8rem 0 .2rem}input{width:100%;padding:.5rem;font:inherit;box-sizing:border-box}
button{margin-top:1rem;padding:.55rem 1rem;font:inherit;cursor:pointer}p.err{color:#b42318}</style></head>
<body><h1>${title}</h1>${body}<p class="err" id="err" role="alert"></p>
<script>const q=location.search.slice(1);const err=(t)=>{document.getElementById("err").textContent=t};
async function post(path,body){const r=await fetch("/api/auth"+path,{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify(body)});
const j=await r.json().catch(()=>({}));if(!r.ok){err(j.message||"That did not work.");return}if(j.url)location.href=j.url;return j}
${script}</script></body></html>`;

const html = (s: string) =>
	new Response(s, {
		headers: {
			"content-type": "text/html; charset=utf-8",
			"content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'",
			"x-frame-options": "DENY",
			"referrer-policy": "no-referrer",
		},
	});

export const signInPage = () =>
	html(
		shell(
			"Sign in to Sentinel",
			`<form id="f"><label for="e">Email</label><input id="e" type="email" autocomplete="username" required>
<label for="p">Password</label><input id="p" type="password" autocomplete="current-password" required><button>Sign in</button></form>`,
			`document.getElementById("f").onsubmit=async(ev)=>{ev.preventDefault();
const j=await post("/sign-in/email",{email:document.getElementById("e").value,password:document.getElementById("p").value,oauth_query:q});
if(j&&!j.url)err("Signed in. Go back to the app that sent you here.")}`,
		),
	);

export const selectCompanyPage = () =>
	html(
		shell(
			"Pick your company",
			`<p>You belong to more than one company. Sentinel works for one at a time.</p><div id="list"></div>`,
			`(async()=>{const r=await fetch("/api/auth/organization/list",{credentials:"same-origin"});const orgs=r.ok?await r.json():[];
const list=document.getElementById("list");for(const o of orgs){const b=document.createElement("button");b.textContent=o.name;
b.onclick=async()=>{const s=await fetch("/api/auth/organization/set-active",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify({organizationId:o.id})});
if(!s.ok)return err("Could not pick that company.");await post("/oauth2/continue",{postLogin:true,oauth_query:q})};list.append(b,document.createElement("br"))}})()`,
		),
	);

export const consentPage = () =>
	html(
		shell(
			"Allow access to Sentinel?",
			`<p>An app wants to use Sentinel as you, for your company: read alerts and cases, file and comment on cases, and propose
or approve actions as far as your role allows.</p><p id="who"></p><button id="yes">Allow</button> <button id="no">Deny</button>`,
			`const p=new URLSearchParams(q);document.getElementById("who").textContent="App: "+(p.get("client_id")||"unknown")+" · Scopes: "+(p.get("scope")||"");
document.getElementById("yes").onclick=()=>post("/oauth2/consent",{accept:true,oauth_query:q});
document.getElementById("no").onclick=()=>post("/oauth2/consent",{accept:false,oauth_query:q});`,
		),
	);
