(function(){
'use strict';
const $=id=>document.getElementById(id);
let currentUser=null,securityRef=null,securityData=null;
function status(msg){const e=$('pinStatus');if(e)e.textContent=msg}
function gate(show,message){
 const box=$('unyilPinGate');if(!box)return;
 box.hidden=!show;
 if(message&&$('pinGateMessage'))$('pinGateMessage').textContent=message;
 if(show){document.body.classList.add('pin-locked');setTimeout(()=>$('pinUnlock')?.focus(),150)}
 else{document.body.classList.remove('pin-locked');if($('pinUnlock'))$('pinUnlock').value=''}
}
async function digest(pin,salt){
 const bytes=new TextEncoder().encode(salt+':'+pin);
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash)).map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function loadSecurity(user){
 currentUser=user||null;securityRef=null;securityData=null;
 if(!user){status('Masuk dengan Google toko untuk mengatur PIN.');gate(false);return}
 const fb=window.unyilFirebase;
 securityRef=fb.doc(fb.db,'users',user.uid,'settings','security');
 try{
  const snap=await fb.getDoc(securityRef);
  securityData=snap.exists()?snap.data():null;
  if(securityData?.pinEnabled)gate(true,'Masukkan PIN toko untuk melanjutkan.');
  else gate(false);
  status(securityData?.pinEnabled?'Kunci PIN aktif untuk akun toko ini.':'PIN belum diaktifkan. Buat PIN untuk mengunci aplikasi.');
  $('pinDisable').hidden=!securityData?.pinEnabled;
 }catch(err){status('Pengaturan PIN gagal dibaca: '+err.message);gate(false)}
}
async function savePin(pin){
 if(!currentUser||!securityRef)throw new Error('Masuk Google toko terlebih dahulu.');
 const salt=Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const pinHash=await digest(pin,salt);
 await window.unyilFirebase.setDoc(securityRef,{pinEnabled:true,pinHash,salt,updatedAt:Date.now()},{merge:true});
 securityData={pinEnabled:true,pinHash,salt};status('PIN berhasil disimpan dan tersinkron untuk akun Google toko ini.');
 $('pinDisable').hidden=false;gate(false);
}
$('pinSetupForm')?.addEventListener('submit',async e=>{
 e.preventDefault();
 if(!currentUser){status('Silakan masuk Google toko dahulu.');return}
 const pin=$('pinNew').value,confirm=$('pinConfirm').value;
 if(!/^\d{6}$/.test(pin)){status('PIN harus tepat 6 angka.');return}
 if(pin!==confirm){status('PIN dan ulangi PIN tidak sama.');return}
 try{await savePin(pin);$('pinNew').value='';$('pinConfirm').value=''}catch(err){status('Gagal menyimpan PIN: '+err.message)}
});
$('pinUnlockForm')?.addEventListener('submit',async e=>{
 e.preventDefault();
 const pin=$('pinUnlock').value;
 if(!securityData?.pinEnabled){gate(false);return}
 try{
  const actual=await digest(pin,securityData.salt);
  if(actual===securityData.pinHash){gate(false);$('pinGateMessage').textContent='';}
  else{$('pinUnlock').value='';$('pinGateMessage').textContent='PIN salah. Coba lagi.'}
 }catch(err){$('pinGateMessage').textContent='Tidak bisa memeriksa PIN. Periksa koneksi internet.'}
});
async function recover(){
 const button=$('pinGateForgot');if(button)button.disabled=true;
 try{
  if(!window.unyilFirebase)throw new Error('Layanan Google belum siap.');
  // Minta verifikasi Google lagi; akun yang benar harus akun toko.
  const user=await window.unyilFirebase.signInGoogle();
  if(currentUser&&user.uid!==currentUser.uid)throw new Error('Gunakan akun Google toko yang sama.');
  currentUser=user;securityRef=window.unyilFirebase.doc(window.unyilFirebase.db,'users',user.uid,'settings','security');
  await window.unyilFirebase.setDoc(securityRef,{pinEnabled:false,pinHash:null,salt:null,updatedAt:Date.now()},{merge:true});
  securityData={pinEnabled:false};gate(false);
  status('PIN lama dinonaktifkan setelah verifikasi Google. Silakan buat PIN baru di sini.');
  $('pinDisable').hidden=true;
 }catch(err){$('pinGateMessage').textContent='Verifikasi gagal: '+(err.message||err)}
 finally{if(button)button.disabled=false}
}
$('pinGateForgot')?.addEventListener('click',recover);
$('pinDisable')?.addEventListener('click',async()=>{
 try{
  if(!currentUser)await window.unyilFirebase.signInGoogle();
  const user=window.unyilFirebase.auth.currentUser;
  if(!user||user.uid!==currentUser.uid)throw new Error('Gunakan akun Google toko yang sama.');
  await window.unyilFirebase.setDoc(securityRef,{pinEnabled:false,pinHash:null,salt:null,updatedAt:Date.now()},{merge:true});
  securityData={pinEnabled:false};gate(false);status('Kunci PIN dimatikan.');
  $('pinDisable').hidden=true;
 }catch(err){status('Tidak bisa mematikan PIN: '+err.message)}
});
window.addEventListener('unyilFirebaseReady',()=>{
 const fb=window.unyilFirebase;if(!fb)return;
 fb.onAuthStateChanged(fb.auth,loadSecurity);
});
if(window.unyilFirebase)window.unyilFirebase.onAuthStateChanged(window.unyilFirebase.auth,loadSecurity);
})();