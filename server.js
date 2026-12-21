const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const config = require("./config");

const app = express();
const PORT = config.port || 3000;
const ROOT = __dirname;
const db = new Database(path.join(ROOT, "data", "routier87.db"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,category TEXT NOT NULL,description TEXT NOT NULL,url TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS downloads(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,category TEXT NOT NULL,version TEXT NOT NULL,instructions TEXT,filename TEXT NOT NULL,original_name TEXT NOT NULL,size INTEGER NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS applications(id INTEGER PRIMARY KEY AUTOINCREMENT,discord_id TEXT NOT NULL,discord_name TEXT NOT NULL,server TEXT NOT NULL,age TEXT,platform TEXT,experience TEXT,motivation TEXT,availability TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,status TEXT DEFAULT 'En attente');
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT UNIQUE COLLATE NOCASE,password_hash TEXT,discord_id TEXT UNIQUE,discord_name TEXT,email_verified INTEGER DEFAULT 0,verify_token TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);
const defaultProjects = [
 ["GTA RP","Jeu & communauté","Retrouve les informations et actualités du projet GTA RP.",""],
 ["Applications","Créations","Mes applications et outils personnels.",""],
 ["Sites Internet","Web","Mes créations et projets web.",""],
 ["Farming Simulator 25","Simulation","Serveurs, mods et candidatures FS25.",""]
];
if (db.prepare("SELECT COUNT(*) n FROM projects").get().n === 0) {
  const insert = db.prepare("INSERT INTO projects(title,category,description,url) VALUES(?,?,?,?)");
  defaultProjects.forEach(p => insert.run(...p));
}
const dirs = ["ets2","dirt-town/windows-r","dirt-town/steam-steamapps","fs25"];
dirs.forEach(d => fs.mkdirSync(path.join(ROOT,"storage",d),{recursive:true}));
fs.mkdirSync(path.join(ROOT,"data"),{recursive:true});

app.set("view engine","ejs");
app.set("views",path.join(ROOT,"views"));
app.use(helmet({contentSecurityPolicy:{directives:{
  defaultSrc:["'self'"], styleSrc:["'self'","'unsafe-inline'","https://fonts.googleapis.com"],
  fontSrc:["'self'","https://fonts.gstatic.com"], imgSrc:["'self'","data:"],
  scriptSrc:["'self'"], connectSrc:["'self'"]
}}}));
app.use(express.urlencoded({extended:false,limit:"1mb"}));
app.use(express.static(path.join(ROOT,"public"),{index:false}));
app.use(session({
  store:new SQLiteStore({db:"sessions.db",dir:path.join(ROOT,"data")}),
  secret:(()=>{
    const secretFile=path.join(ROOT,"data","session-secret.key");
    if(!fs.existsSync(secretFile))fs.writeFileSync(secretFile,crypto.randomBytes(48).toString("hex"),{mode:0o600});
    return fs.readFileSync(secretFile,"utf8").trim();
  })(),
  resave:false,saveUninitialized:false,
  cookie:{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",maxAge:7*24*60*60*1000}
}));
app.use((req,res,next)=>{
  res.locals.user=req.session.user||null;
  res.locals.discordInvite=config.discord.inviteUrl||"#";
  res.locals.currentPath=req.path;
  next();
});
const limiter=rateLimit({windowMs:15*60*1000,limit:100,standardHeaders:true,legacyHeaders:false});
app.use(limiter);
const isAdmin=(req,res,next)=>{
  if(req.session.user && req.session.user.method==="discord" && config.adminDiscordId && req.session.user.id===config.adminDiscordId) return next();
  return res.status(403).render("message",{title:"Accès réservé",message:"Cette zone est réservée à l'administrateur du site."});
};
const safeCategory = c => ["ets2","dirt-windows","dirt-steam","fs25"].includes(c);
const categoryFolder = c => ({ets2:"ets2","dirt-windows":"dirt-town/windows-r","dirt-steam":"dirt-town/steam-steamapps",fs25:"fs25"}[c]);
const upload = multer({
  storage:multer.diskStorage({
    destination:(req,file,cb)=>cb(null,path.join(ROOT,"storage",categoryFolder(req.body.category)||"fs25")),
    filename:(req,file,cb)=>cb(null,crypto.randomUUID()+path.extname(file.originalname).toLowerCase())
  }),
  limits:{fileSize:(Number(config.maxUploadMb)||500)*1024*1024},
  fileFilter:(req,file,cb)=>{
    const ext=path.extname(file.originalname).toLowerCase();
    cb(null,[".zip",".7z",".rar",".pdf"].includes(ext));
  }
});
function page(res,title,description,extra={}){res.render("page",{title,description,...extra});}


function mailerReady(){return !!(config.email.host && config.email.user && config.email.password);}
async function sendVerification(email,token){
 if(!mailerReady()) throw new Error("SMTP non configuré");
 const transporter=nodemailer.createTransport({host:config.email.host,port:config.email.port,secure:config.email.secure,auth:{user:config.email.user,pass:config.email.password}});
 const link=(config.baseUrl||"http://localhost:"+PORT)+"/auth/verify?token="+encodeURIComponent(token);
 await transporter.sendMail({from:config.email.from,to:email,subject:"Confirme ton adresse e-mail — ROUTIER 87",text:"Confirme ton adresse : "+link,html:"<h2>Bienvenue sur ROUTIER 87</h2><p><a href='"+link+"'>Confirmer mon adresse e-mail</a></p>"});
}
app.get("/inscription",(req,res)=>page(res,"Créer un compte","Crée ton compte ROUTIER 87.",{view:"register"}));
app.post("/inscription",rateLimit({windowMs:3600000,limit:5}),async(req,res)=>{
 const email=String(req.body.email||"").trim().toLowerCase(),password=String(req.body.password||"");
 if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)||password.length<10)return res.status(400).render("message",{title:"Informations incorrectes",message:"Adresse e-mail invalide ou mot de passe trop court (10 caractères minimum)."});
 if(!mailerReady())return res.status(503).render("message",{title:"Inscription e-mail à activer",message:"La vérification e-mail nécessite un service SMTP configuré dans config.js. La connexion Discord reste disponible."});
 const token=crypto.randomBytes(32).toString("hex"),hash=await bcrypt.hash(password,12);
 try{db.prepare("INSERT INTO users(email,password_hash,verify_token) VALUES(?,?,?)").run(email,hash,token);await sendVerification(email,token);page(res,"Vérification e-mail","Un lien de confirmation a été envoyé à "+email+".",{view:"email-pending"});}
 catch(e){console.error(e);res.status(400).render("message",{title:"Inscription impossible",message:"Cette adresse est peut-être déjà utilisée ou l'envoi du courriel a échoué."});}
});
app.get("/auth/verify",(req,res)=>{
 const user=db.prepare("SELECT id,email FROM users WHERE verify_token=?").get(String(req.query.token||""));
 if(!user)return res.status(400).render("message",{title:"Lien invalide",message:"Le lien est invalide ou a déjà été utilisé."});
 db.prepare("UPDATE users SET email_verified=1,verify_token=NULL WHERE id=?").run(user.id);
 req.session.user={id:"email-"+user.id,username:user.email,method:"email"};res.redirect("/candidatures");
});
app.get("/connexion",(req,res)=>page(res,"Connexion","Connecte-toi à ROUTIER 87.",{view:"login"}));
app.post("/connexion",rateLimit({windowMs:900000,limit:8}),async(req,res)=>{
 const email=String(req.body.email||"").trim().toLowerCase(),password=String(req.body.password||"");
 const user=db.prepare("SELECT * FROM users WHERE email=?").get(email);
 if(!user||!user.password_hash||!(await bcrypt.compare(password,user.password_hash)))return res.status(401).render("message",{title:"Connexion refusée",message:"Adresse e-mail ou mot de passe incorrect."});
 if(!user.email_verified)return res.status(403).render("message",{title:"Adresse non confirmée",message:"Confirme ton adresse e-mail avant de te connecter."});
 req.session.user={id:"email-"+user.id,username:user.email,method:"email"};res.redirect(req.session.afterLogin||"/candidatures");delete req.session.afterLogin;
});

app.get("/",(req,res)=>page(res,"Accueil","Le portail officiel des créations ROUTIER 87.",{view:"home"}));
app.get("/projets",(req,res)=>page(res,"Mes projets","Découvre tous les projets ROUTIER 87.",{view:"projects",projects:db.prepare("SELECT * FROM projects ORDER BY id DESC").all()}));
app.get("/projets/:id",(req,res)=>{
 const project=db.prepare("SELECT * FROM projects WHERE id=?").get(req.params.id);
 if(!project)return res.status(404).render("message",{title:"Projet introuvable",message:"Ce projet n'existe pas."});
 page(res,project.title,project.description,{view:"project-detail",project});
});
app.get("/farming-simulator-25",(req,res)=>page(res,"Farming Simulator 25","Serveurs, mods et communauté.",{view:"fs25"}));
app.get("/telechargements",(req,res)=>page(res,"Téléchargements","Retrouve les fichiers partagés par ROUTIER 87.",{view:"downloads-home"}));
app.get("/telechargements/:category",(req,res)=>{
 const cat=req.params.category;
 const allowed={ets2:"ets2","dirt-town":"dirt-town",fs25:"fs25"};
 if(!allowed[cat])return res.status(404).render("message",{title:"Catégorie introuvable",message:"Cette rubrique n'existe pas."});
 const rows=db.prepare("SELECT * FROM downloads WHERE category IN ("+(cat==="dirt-town"?"'dirt-windows','dirt-steam'":"?")+") ORDER BY created_at DESC").all(...(cat==="dirt-town"?[]:[cat]));
 page(res,({ets2:"ETS2 – DLC", "dirt-town":"Dirt Town – Mods",fs25:"FS25 – Mods"})[cat],"Fichiers et instructions d'installation.",{view:"download-list",category:cat,downloads:rows});
});
app.get("/candidatures",(req,res)=>page(res,"Candidatures FS25","Rejoins l'un des serveurs Farming Simulator 25.",{view:"applications"}));

app.get("/auth/discord",(req,res)=>{
 if(!config.discord.clientId || !config.discord.redirectUri)return res.status(503).render("message",{title:"Connexion Discord à configurer",message:"L'administrateur doit renseigner les identifiants OAuth2 Discord dans le fichier .env."});
 const state=crypto.randomBytes(24).toString("hex");req.session.oauthState=state;
 const params=new URLSearchParams({client_id:config.discord.clientId,redirect_uri:config.discord.redirectUri,response_type:"code",scope:"identify",state});
 res.redirect("https://discord.com/oauth2/authorize?"+params.toString());
});
app.get("/auth/discord/callback",async(req,res)=>{
 if(!req.query.code || !req.query.state || req.query.state!==req.session.oauthState)return res.status(400).render("message",{title:"Connexion impossible",message:"La vérification de sécurité a échoué. Réessaie."});
 delete req.session.oauthState;
 try{
  const tokenRes=await fetch("https://discord.com/api/oauth2/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:config.discord.clientId,client_secret:config.discord.clientSecret,grant_type:"authorization_code",code:req.query.code,redirect_uri:config.discord.redirectUri})});
  const token=await tokenRes.json();if(!token.access_token)throw new Error("OAuth token unavailable");
  const userRes=await fetch("https://discord.com/api/users/@me",{headers:{Authorization:"Bearer "+token.access_token}});
  const user=await userRes.json();if(!user.id)throw new Error("Discord identity unavailable");
  const displayName=user.global_name||user.username;
  db.prepare("INSERT INTO users(discord_id,discord_name,email_verified) VALUES(?,?,1) ON CONFLICT(discord_id) DO UPDATE SET discord_name=excluded.discord_name").run(user.id,displayName);
  req.session.user={id:user.id,username:displayName,avatar:user.avatar,method:"discord"};
  res.redirect(req.session.afterLogin||"/candidatures");delete req.session.afterLogin;
 }catch(e){console.error(e);res.status(502).render("message",{title:"Erreur Discord",message:"La connexion Discord n'a pas abouti. Vérifie la configuration OAuth2."});}
});
app.post("/auth/logout",(req,res)=>req.session.destroy(()=>res.redirect("/")));

app.post("/candidatures",rateLimit({windowMs:60*60*1000,limit:5}),async(req,res)=>{
 if(!req.session.user){req.session.afterLogin="/candidatures";return res.redirect("/connexion");}
 const {server,age,platform,experience,motivation,availability,accepted}=req.body;
 if(!["forestier","agricole"].includes(server)||!motivation||accepted!=="yes")return res.status(400).render("message",{title:"Formulaire incomplet",message:"Choisis un serveur, explique ta motivation et accepte le règlement."});
 const result=db.prepare("INSERT INTO applications(discord_id,discord_name,server,age,platform,experience,motivation,availability) VALUES(?,?,?,?,?,?,?,?)").run((req.session.user.method==="discord"?req.session.user.id:"email:"+req.session.user.id),req.session.user.username,server,age||"",platform||"",experience||"",motivation,availability||"");
 if(config.discord.applicationWebhook){
  const payload={embeds:[{title:"Nouvelle candidature FS25 #"+result.lastInsertRowid,color:3447003,fields:[
   {name:"Discord",value:req.session.user.username+" ("+req.session.user.id+")",inline:true},
   {name:"Serveur",value:server==="forestier"?"Forestier – PC uniquement":"Agricole – Crossplay",inline:true},
   {name:"Âge",value:age||"Non renseigné",inline:true},{name:"Plateforme",value:platform||"Non renseignée",inline:true},
   {name:"Expérience",value:experience||"Non renseignée"},{name:"Motivation",value:motivation.slice(0,1000)},
   {name:"Disponibilités",value:availability||"Non renseignées"}]}]};
  try{await fetch(config.discord.applicationWebhook,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});}catch(e){console.error("Webhook Discord:",e.message);}
 }
 page(res,"Candidature envoyée","Ta candidature a bien été enregistrée. L'équipe ROUTIER 87 pourra te recontacter sur Discord.",{view:"success",applicationId:result.lastInsertRowid});
});

app.get("/admin",isAdmin,(req,res)=>res.redirect("/admin/dashboard"));
app.get("/admin/dashboard",isAdmin,(req,res)=>page(res,"Administration","Gestion du portail ROUTIER 87.",{view:"admin",projects:db.prepare("SELECT * FROM projects ORDER BY id DESC").all(),downloads:db.prepare("SELECT * FROM downloads ORDER BY created_at DESC").all(),applications:db.prepare("SELECT * FROM applications ORDER BY created_at DESC").all()}));
app.post("/admin/projects",isAdmin,(req,res)=>{
 const {title,category,description,url}=req.body;if(!title||!description)return res.status(400).send("Titre et description obligatoires.");
 db.prepare("INSERT INTO projects(title,category,description,url) VALUES(?,?,?,?)").run(title,category||"Projet",description,url||"");res.redirect("/admin/dashboard");
});
app.post("/admin/projects/:id/delete",isAdmin,(req,res)=>{db.prepare("DELETE FROM projects WHERE id=?").run(req.params.id);res.redirect("/admin/dashboard");});
app.post("/admin/uploads",isAdmin,(req,res)=>{
 upload.single("file")(req,res,err=>{
  if(err)return res.status(400).render("message",{title:"Envoi refusé",message:err.code==="LIMIT_FILE_SIZE"?"Fichier trop volumineux.":"Format refusé. Utilise ZIP, 7Z, RAR ou PDF."});
  const {title,category,version,instructions}=req.body;
  if(!req.file||!safeCategory(category)||!title||!version){if(req.file)fs.unlinkSync(req.file.path);return res.status(400).send("Informations de fichier manquantes.");}
  db.prepare("INSERT INTO downloads(title,category,version,instructions,filename,original_name,size) VALUES(?,?,?,?,?,?,?)").run(title,category,version,instructions||"",req.file.filename,req.file.originalname,req.file.size);
  res.redirect("/admin/dashboard");
 });
});
app.post("/admin/downloads/:id/delete",isAdmin,(req,res)=>{
 const item=db.prepare("SELECT * FROM downloads WHERE id=?").get(req.params.id);
 if(item){const p=path.join(ROOT,"storage",categoryFolder(item.category),item.filename);if(fs.existsSync(p))fs.unlinkSync(p);db.prepare("DELETE FROM downloads WHERE id=?").run(item.id);}
 res.redirect("/admin/dashboard");
});
app.post("/admin/applications/:id/status",isAdmin,(req,res)=>{
 if(["En attente","Acceptée","Refusée"].includes(req.body.status))db.prepare("UPDATE applications SET status=? WHERE id=?").run(req.body.status,req.params.id);
 res.redirect("/admin/dashboard#candidatures");
});
app.get("/download/:id", (req,res)=>{
 const item=db.prepare("SELECT * FROM downloads WHERE id=?").get(req.params.id);
 if(!item)return res.status(404).render("message",{title:"Fichier introuvable",message:"Ce téléchargement n'existe plus."});
 const file=path.join(ROOT,"storage",categoryFolder(item.category),item.filename);
 if(!fs.existsSync(file))return res.status(404).render("message",{title:"Fichier indisponible",message:"Le fichier a été déplacé ou supprimé."});
 res.download(file,item.original_name);
});
app.use((req,res)=>res.status(404).render("message",{title:"Page introuvable",message:"Cette page n'existe pas. Retourne à l'accueil."}));
app.listen(PORT,()=>console.log(`ROUTIER 87 disponible sur le port ${PORT}`));
