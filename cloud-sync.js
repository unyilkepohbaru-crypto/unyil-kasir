(function(){
'use strict';
const STORES=['products','sales','stock'];
let cloudUser=null, applyingRemote=false, listeners=[], syncTimer=null, syncing=false;
const el=id=>document.getElementById(id);
function status(message,ok){
 const node=el('cloudStatus');
 if(node){node.textContent=message;node.style.color=ok?'#15803d':'#b45309';}
}
function makeId(){
 return (window.crypto&&crypto.randomUUID)?crypto.randomUUID():('u'+Date.now().toString(36)+Math.random().toString(36).slice(2));
}
function collectionFor(store){
 return window.unyilFirebase.collection(window.unyilFirebase.db,'users',cloudUser.uid,store);
}
function clean(record){
 const out={...record};delete out.id;return out;
}
async function writeRemote(store,record){
 if(!cloudUser||applyingRemote||!record?._cloudId)return;
 const ref=window.unyilFirebase.doc(collectionFor(store),record._cloudId);
 await window.unyilFirebase.setDoc(ref,clean(record),{merge:true});
}
window.unyilCloudQueueUpsert=(store,record)=>{
 if(!cloudUser||applyingRemote||window.unyilCloudApplying)return;
 clearTimeout(syncTimer);
 syncTimer=setTimeout(()=>writeRemote(store,record).catch(error=>status('Belum tersinkron: '+error.message,false)),450);
};
window.unyilCloudQueueDelete=(store,record)=>{
 if(!cloudUser||applyingRemote||window.unyilCloudApplying||!record?._cloudId)return;
 const tombstone={_cloudId:record._cloudId,_deleted:true,_updatedAt:Date.now()};
 writeRemote(store,tombstone).catch(error=>status('Gagal menyinkronkan penghapusan: '+error.message,false));
};
async function applyRemote(store,data){
 const local=await window.all(store);
 const found=local.find(item=>item._cloudId===data._cloudId);
 if(data._deleted){
  if(found){
   applyingRemote=true;window.unyilCloudApplying=true;
   try{await window.del(store,found.id);}finally{applyingRemote=false;window.unyilCloudApplying=false;}
  }
  return;
 }
 const remoteTime=Number(data._updatedAt||0),localTime=Number(found?._updatedAt||0);
 if(found&&localTime>=remoteTime)return;
 applyingRemote=true;window.unyilCloudApplying=true;
 try{
  const record={...data};delete record.id;
  if(found)record.id=found.id;
  await window.put(store,record);
 }finally{applyingRemote=false;window.unyilCloudApplying=false;}
}
async function syncAll(){
 if(!cloudUser||syncing)return;
 syncing=true;status('Menyinkronkan data…',false);
 try{
  for(const store of STORES){
   const remoteSnap=await window.unyilFirebase.getDocs(collectionFor(store));
   const remote=new Map();
   remoteSnap.forEach(snapshot=>remote.set(snapshot.id,{...snapshot.data(),_cloudId:snapshot.id}));
   let local=await window.all(store);
   applyingRemote=true;window.unyilCloudApplying=true;
   try{
    for(const item of local){
     if(!item._cloudId){
      item._cloudId=makeId();item._updatedAt=item._updatedAt||Date.now();
      await window.put(store,item);
     }
    }
   }finally{applyingRemote=false;window.unyilCloudApplying=false;}
   local=await window.all(store);
   for(const item of local){
    const remoteItem=remote.get(item._cloudId);
    if(!remoteItem||Number(item._updatedAt||0)>Number(remoteItem._updatedAt||0)){
     await writeRemote(store,item);
    }else if(Number(remoteItem._updatedAt||0)>Number(item._updatedAt||0)||remoteItem._deleted){
     await applyRemote(store,remoteItem);
    }
   }
   for(const [id,item] of remote){
    if(!local.some(record=>record._cloudId===id))await applyRemote(store,item);
   }
  }
  status('Tersinkron • '+new Date().toLocaleTimeString('id-ID'),true);
  if(typeof window.render==='function')await window.render();
 }catch(error){
  status('Sinkronisasi gagal: '+error.message,false);
 }finally{syncing=false;}
}
function watchRemote(){
 listeners.forEach(unsubscribe=>unsubscribe());listeners=[];
 for(const store of STORES){
  const unsubscribe=window.unyilFirebase.onSnapshot(collectionFor(store),snapshot=>{
   if(!cloudUser||syncing)return;
   snapshot.docChanges().forEach(change=>{
    if(change.type==='removed')return;
    const data={...change.doc.data(),_cloudId:change.doc.id};
    applyRemote(store,data).then(()=>{if(typeof window.render==='function')return window.render();}).catch(error=>console.error(error));
   });
  },error=>status('Koneksi cloud terputus: '+error.message,false));
  listeners.push(unsubscribe);
 }
}
function showUser(user){
 const account=el('cloudAccount'),login=el('cloudLogin'),logout=el('cloudLogout'),sync=el('cloudSync');
 if(account)account.textContent=user?'Terhubung: '+(user.email||user.displayName||'Akun Google'):'Belum masuk';
 if(login)login.hidden=!!user;if(logout)logout.hidden=!user;if(sync)sync.hidden=!user;
}
async function onUser(user){
 cloudUser=user||null;showUser(cloudUser);
 listeners.forEach(unsubscribe=>unsubscribe());listeners=[];
 if(!cloudUser){status('Data tetap tersimpan di HP ini. Masuk Google untuk sinkronisasi antar-HP.',false);return;}
 status('Login berhasil. Menyiapkan sinkronisasi…',false);
 await syncAll();watchRemote();
}
function start(){
 const fb=window.unyilFirebase;
 if(!fb||!window.unyilDbReadyFlag)return;
 const login=el('cloudLogin'),logout=el('cloudLogout'),sync=el('cloudSync');
 if(login&&!login.dataset.bound){
  login.dataset.bound='1';
  login.addEventListener('click',async()=>{
   try{login.disabled=true;status('Membuka login Google…',false);await fb.signInGoogle();}
   catch(error){status('Login gagal: '+(error.message||error),false);}
   finally{login.disabled=false;}
  });
 }
 if(logout&&!logout.dataset.bound){
  logout.dataset.bound='1';
  logout.addEventListener('click',async()=>{
   try{await fb.signOut();}catch(error){status('Gagal keluar: '+error.message,false);}
  });
 }
 if(sync&&!sync.dataset.bound){sync.dataset.bound='1';sync.addEventListener('click',syncAll);}
 if(!window.unyilAuthListenerBound){
  window.unyilAuthListenerBound=true;
  fb.onAuthStateChanged(fb.auth,onUser);
 }
}
window.addEventListener('unyilFirebaseReady',start);
window.addEventListener('unyilDbReady',start);
if(window.unyilFirebase&&window.unyilDbReadyFlag)start();
})();