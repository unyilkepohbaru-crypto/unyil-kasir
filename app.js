const DB='unyil-kasir-v1';let db,cart=[],stream=null,paymentMethod='Tunai',selectedStockId=null;
function updateTodayDate(){let el=$('todayDate');if(el)el.textContent=new Date().toLocaleDateString('id-ID',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}
const getStoreName=()=>localStorage.getItem('unyilKasirStoreName')||'UNYIL PRINTING';
const getStoreAddress=()=>localStorage.getItem('unyilKasirStoreAddress')||'';
const getStoreLogo=()=>localStorage.getItem('unyilKasirStoreLogo')||'';
const $=id=>document.getElementById(id),money=n=>'Rp'+Number(n||0).toLocaleString('id-ID'),today=()=>new Date().toISOString().slice(0,10);
function toast(s){$('toast').textContent=s;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',2400)}

let kasirAudioContext=null;
function prepareKasirAudio(){
 try{
  const AudioCtx=window.AudioContext||window.webkitAudioContext;
  if(!AudioCtx)return null;
  if(!kasirAudioContext)kasirAudioContext=new AudioCtx();
  if(kasirAudioContext.state==='suspended')kasirAudioContext.resume();
  return kasirAudioContext;
 }catch(err){return null}
}
function kasirTone(frequency,start,duration,volume=.12){
 const ctx=prepareKasirAudio();if(!ctx)return;
 try{
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type='sine';osc.frequency.setValueAtTime(frequency,ctx.currentTime+start);
  gain.gain.setValueAtTime(.0001,ctx.currentTime+start);
  gain.gain.exponentialRampToValueAtTime(volume,ctx.currentTime+start+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+start+duration);
  osc.connect(gain);gain.connect(ctx.destination);
  osc.start(ctx.currentTime+start);osc.stop(ctx.currentTime+start+duration+.02);
 }catch(err){}
}
function soundBarcode(){kasirTone(1850,0,.095,.10)}
function soundPayment(){kasirTone(880,0,.13,.13);kasirTone(1175,.15,.18,.13)}
function soundChange(){kasirTone(1046,0,.12,.13);kasirTone(1318,.14,.12,.13);kasirTone(1568,.28,.24,.13)}

async function speakThankYouAfterPayment(){
 const message='Terima kasih sudah berbelanja di toko kami.';
 // Beri jeda agar bunyi konfirmasi pembayaran selesai terlebih dahulu.
 await new Promise(resolve=>setTimeout(resolve,350));
 try{
  // APK memakai mesin Text-to-Speech Android asli melalui plugin Capacitor.
  if(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()&&window.UnyilTTS){
   await window.UnyilTTS.speak({text:message,lang:'id-ID',rate:0.9,pitch:1.0,volume:1.0,queueStrategy:0});
   return;
  }
  // Web memakai plugin TTS (Web Speech) dan fallback browser.
  if(window.UnyilTTS){
   await window.UnyilTTS.speak({text:message,lang:'id-ID',rate:0.9,pitch:1.0,volume:1.0,queueStrategy:0});
   return;
  }
  if('speechSynthesis' in window&&typeof SpeechSynthesisUtterance!=='undefined'){
   window.speechSynthesis.cancel();
   const utterance=new SpeechSynthesisUtterance(message);
   utterance.lang='id-ID';utterance.rate=0.9;utterance.pitch=1;utterance.volume=1;
   window.speechSynthesis.speak(utterance);
  }else{
   toast('Transaksi berhasil, tetapi suara bicara tidak tersedia di perangkat ini.');
  }
 }catch(err){
  console.error('UNYIL KASIR TTS:',err);
  try{
   if('speechSynthesis' in window&&typeof SpeechSynthesisUtterance!=='undefined'){
    window.speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(message);
    utterance.lang='id-ID';utterance.rate=0.9;utterance.pitch=1;utterance.volume=1;
    window.speechSynthesis.speak(utterance);
   }else toast('Transaksi berhasil, suara bicara belum tersedia.');
  }catch(fallbackError){toast('Transaksi berhasil, suara bicara gagal dijalankan.');}
 }
}

function openDB(){return new Promise((ok,no)=>{let r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{let d=r.result;for(let n of ['products','sales','stock'])if(!d.objectStoreNames.contains(n))d.createObjectStore(n,{keyPath:'id',autoIncrement:true})};r.onsuccess=()=>{db=r.result;ok()};r.onerror=()=>no(r.error)})}
function all(store){return new Promise((ok,no)=>{let r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
function put(store,obj){const record={...obj,_cloudId:obj._cloudId||(window.crypto&&crypto.randomUUID?crypto.randomUUID():('u'+Date.now().toString(36)+Math.random().toString(36).slice(2))),_updatedAt:window.unyilCloudApplying?Number(obj._updatedAt||Date.now()):Date.now()};return new Promise((ok,no)=>{let t=db.transaction(store,'readwrite'),r=t.objectStore(store).put(record);r.onsuccess=()=>{if(window.unyilCloudQueueUpsert)window.unyilCloudQueueUpsert(store,record);ok(r.result)};r.onerror=()=>no(r.error)})}
function del(store,id){return new Promise(ok=>{let t=db.transaction(store,'readwrite'),os=t.objectStore(store),g=os.get(id);g.onsuccess=()=>{const old=g.result;os.delete(id);if(old&&window.unyilCloudQueueDelete)window.unyilCloudQueueDelete(store,old)};t.oncomplete=ok})}
async function products(){return (await all('products')).sort((a,b)=>a.name.localeCompare(b.name))}
async function render(){let ps=await products();renderLowStock(ps);$('productList').innerHTML=ps.map(p=>`<div class="line product-line">${p.photo?`<img class="product-thumb" src="${p.photo}" alt="${esc(p.name)}">`:''}<div class="product-line-info"><b>${esc(p.name)}</b><small>Kode: ${esc(p.barcode||'-')} • Stok: ${p.stock} • Harga beli: ${money(p.cost)} • Harga jual: ${money(p.price)}</small></div><div class="product-actions"><button type="button" class="edit-product" data-edit="${p.id}">EDIT</button><button type="button" data-del="${p.id}">Hapus</button></div></div>`).join('')||'<p class="empty">Belum ada barang.</p>';renderStockChoices();$('itemCount').textContent=ps.length;renderChoices();renderCart();await renderReports();await renderStock()}
async function renderStockChoices(){
let q=$('stockSearch').value.trim().toLowerCase(),ps=await products();
let matches=ps.filter(p=>!q||p.name.toLowerCase().includes(q)||(p.barcode||'').toLowerCase().includes(q));
$('stockChoices').innerHTML=matches.slice(0,20).map(p=>`<div class="choice"><div><b>${esc(p.name)}</b><small>Barcode: ${esc(p.barcode||'-')} • Stok: ${p.stock}</small></div><button type="button" data-stock-pick="${p.id}">Pilih</button></div>`).join('')||'<p class="empty">Barang tidak ditemukan. Tambahkan dahulu di menu Barang.</p>';
if(q){let exact=ps.find(p=>p.barcode&&p.barcode.toLowerCase()===q);if(exact)selectStockProduct(exact.id)}
}
async function selectStockProduct(id){
let p=(await products()).find(x=>x.id===Number(id));if(!p)return;
selectedStockId=p.id;$('stockSearch').value=p.barcode||p.name;
$('stockSelected').textContent='✅ BARANG DITEMUKAN: '+p.name+' • Barcode: '+(p.barcode||'-')+' • Stok saat ini: '+p.stock;
$('stockChoices').innerHTML='<div class="choice"><b>'+esc(p.name)+'</b><small>Stok saat ini: '+p.stock+'</small><button type="button" id="stockChange">Ganti</button></div>';
}
function renderLowStock(ps){
let low=ps.filter(p=>Number(p.stock)<=2),box=$('lowStockAlert');
if(!box)return;
box.hidden=low.length===0;
box.innerHTML=low.length?'<b>⚠️ PERINGATAN STOK MENIPIS</b><div>'+low.map(p=>'<div class="low-stock-item"><span>'+esc(p.name)+'</span><strong>Sisa '+Number(p.stock)+'</strong></div>').join('')+'</div>':'';
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function getBarcodeCameraConstraints(selectId){
 const choice=$(selectId)?.value||'default';
 if(choice==='usb-hid'||choice==='bluetooth-hid')throw new Error('Mode scanner pistol tidak memakai kamera. Pilih kolom barcode, lalu scan; scanner akan mengetik kode dan Enter.');
 if(choice==='default')return true;
 if(choice==='usb'){
  if(!navigator.mediaDevices?.enumerateDevices)throw new Error('Browser tidak mendukung deteksi kamera. Gunakan Chrome terbaru melalui HTTPS.');
  let devices=await navigator.mediaDevices.enumerateDevices();
  let cameras=devices.filter(d=>d.kind==='videoinput'&&d.deviceId);
  let usb=cameras.find(d=>/usb|uvc|external/i.test(d.label||''));
  if(!usb&&!cameras.length){
   // Minta izin dahulu supaya Chrome menampilkan nama kamera pada enumerateDevices.
   let temp;
   try{temp=await navigator.mediaDevices.getUserMedia({audio:false,video:true});}
   catch(err){throw new Error('Izin kamera belum diberikan atau kamera sedang dipakai aplikasi lain. Aktifkan izin kamera di Chrome.');}
   temp.getTracks().forEach(t=>t.stop());
   devices=await navigator.mediaDevices.enumerateDevices();
   cameras=devices.filter(d=>d.kind==='videoinput'&&d.deviceId);
   usb=cameras.find(d=>/usb|uvc|external/i.test(d.label||''));
  }
  if(!usb&&cameras.length>1)usb=cameras[cameras.length-1];
  if(!usb&&cameras.length===1)usb=cameras[0];
  if(!usb)throw new Error('Kamera USB belum terdeteksi. Periksa kabel USB, port, dan izin kamera laptop.');
  return {deviceId:{exact:usb.deviceId}};
 }
 if(choice==='environment'||choice==='user')return {facingMode:{ideal:choice}};
 return true;
}
async function openBarcodeCamera(selectId){
 const choice=$(selectId)?.value||'default';
 if(window.unyilCamera?.requestPermissions){
  const permission=await window.unyilCamera.requestPermissions({permissions:['camera']});
  if(permission?.camera==='denied')throw new Error('Izin kamera ditolak. Aktifkan izin Kamera pada Pengaturan Android.');
 }
 if(!navigator.mediaDevices?.getUserMedia)throw new Error('Kamera tidak tersedia. Buka web melalui HTTPS di Google Chrome dan izinkan akses kamera.');
 const constraints=await getBarcodeCameraConstraints(selectId);
 try{
  return await navigator.mediaDevices.getUserMedia({audio:false,video:constraints});
 }catch(firstError){
  if(choice==='usb'||choice==='usb-hid'||choice==='bluetooth-hid')throw firstError;
  // Desktop webcam tidak selalu memiliki label/facingMode depan-belakang.
  try{return await navigator.mediaDevices.getUserMedia({audio:false,video:true});}
  catch(secondError){throw new Error('Kamera gagal dibuka. Tutup aplikasi lain yang memakai kamera, lalu izinkan kamera di Chrome. ('+(secondError?.message||firstError?.message||'izin kamera')+')');}
 }
}
async function refreshBarcodeCameraChoices(){
 for(const id of ['saleCameraChoice','productCameraChoice','stockCameraChoice']){
  const sel=$(id);if(!sel)continue;
  const usb=sel.querySelector('option[value="usb"]');if(!usb)continue;
  try{
   let ds=await navigator.mediaDevices.enumerateDevices();
   let cams=ds.filter(d=>d.kind==='videoinput');
   const found=cams.some(d=>/usb|uvc|external/i.test(d.label||''));
   usb.textContent=found?'Kamera USB terdeteksi':'Kamera USB / webcam eksternal';
  }catch{}
 }
}
function scannerTargetForChoice(selectId){
 return selectId==='saleCameraChoice'?'scanInput':selectId==='productCameraChoice'?'pBarcode':'stockSearch';
}
document.addEventListener('change',e=>{
 if(!e.target.matches('.camera-choice'))return;
 const mode=e.target.value;
 if(mode==='usb-hid'||mode==='bluetooth-hid'){
  const target=$(scannerTargetForChoice(e.target.id));
  if(target){target.focus();target.placeholder='Siap scan scanner '+(mode==='usb-hid'?'USB':'Bluetooth')+' — arahkan scanner ke barcode';}
  toast('Mode scanner '+(mode==='usb-hid'?'USB':'Bluetooth')+' dipilih. Scanner pistol akan mengirim kode seperti keyboard, lalu tekan Enter otomatis.');
 }else{
  const target=$(scannerTargetForChoice(e.target.id));
  if(target)target.placeholder=e.target.id==='saleCameraChoice'?'Scan / ketik barcode barang':e.target.id==='productCameraChoice'?'Scan atau isi kode':'Scan barcode atau ketik nama barang';
  refreshBarcodeCameraChoices();
 }
});
$('pBarcode').addEventListener('keydown',e=>{
 if(e.key==='Enter'){e.preventDefault();$('pCost').focus();}
});

let productCameraStream=null,productScanBusy=false,productLastCode='',productLastScanAt=0;
async function toggleProductBarcodeCamera(){
 const btn=$('productCameraBtn'),video=$('productScanner');
 if(productCameraStream){
  productCameraStream.getTracks().forEach(t=>t.stop());productCameraStream=null;video.pause();video.srcObject=null;video.hidden=true;btn.textContent='📷 SCAN BARCODE DENGAN KAMERA';return;
 }
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast('Kamera tidak tersedia. Buka halaman melalui HTTPS dan izinkan akses kamera.');return}
 try{
  productCameraStream=await openBarcodeCamera('productCameraChoice');
  video.srcObject=productCameraStream;video.hidden=false;await video.play();btn.textContent='TUTUP KAMERA';
  if(!('BarcodeDetector'in window)){toast('Kamera sudah terbuka. Untuk membaca barcode, perbarui Chrome ke versi terbaru.');return}
  const detector=new BarcodeDetector();
  const scanProduct=async()=>{
   if(!productCameraStream||productScanBusy)return;
   try{
    const codes=await detector.detect(video);
    if(codes.length){
     const code=codes[0].rawValue,now=Date.now();
     if(code!==productLastCode||now-productLastScanAt>1800){
      productLastCode=code;productLastScanAt=now;
      $('pBarcode').value=code;$('pBarcode').focus();toast('Barcode terbaca: '+code);
     }
    }
   }catch(err){}
   if(productCameraStream)requestAnimationFrame(scanProduct);
  };
  requestAnimationFrame(scanProduct);
 }catch(err){if(productCameraStream)productCameraStream.getTracks().forEach(t=>t.stop());productCameraStream=null;video.hidden=true;btn.textContent='📷 SCAN BARCODE DENGAN KAMERA';toast('Kamera gagal: '+(err?.name||'Error')+' — '+(err?.message||'periksa izin kamera HP'))}
}
document.addEventListener('click',e=>{
 const btn=e.target.closest&&e.target.closest('#productCameraBtn');
 if(!btn)return;
 e.preventDefault();e.stopPropagation();toggleProductBarcodeCamera();
},true);
async function readProductPhoto(file){
 if(!file)return '';
 if(!file.type.startsWith('image/'))throw new Error('File harus berupa foto');
 if(file.size>12*1024*1024)throw new Error('Ukuran foto maksimal 12 MB');
 const bitmap=await createImageBitmap(file),scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 return canvas.toDataURL('image/jpeg',.78);
}
$('pPhoto').onchange=async()=>{
 const file=$('pPhoto').files?.[0],box=$('pPhotoPreview');
 if(!file){box.hidden=true;box.innerHTML='';return}
 try{const photo=await readProductPhoto(file);box.innerHTML='<img alt="Pratinjau foto barang" src="'+photo+'">';box.hidden=false}
 catch(err){$('pPhoto').value='';box.hidden=true;toast(err.message||'Foto tidak bisa dibaca')}
};
$('productForm').onsubmit=async e=>{
 e.preventDefault();
 let p={name:$('pName').value.trim(),barcode:$('pBarcode').value.trim(),cost:+$('pCost').value,price:+$('pPrice').value,stock:+$('pStock').value};
 if(!p.name||p.price<0)return;
 let ps=await products();if(p.barcode&&ps.some(x=>x.barcode===p.barcode)){toast('Barcode sudah digunakan');return}
 try{const file=$('pPhoto').files?.[0];if(file)p.photo=await readProductPhoto(file)}
 catch(err){toast(err.message||'Foto gagal diproses');return}
 await put('products',p);e.target.reset();$('pStock').value=0;$('pPhotoPreview').hidden=true;$('pPhotoPreview').innerHTML='';toast('Barang berhasil disimpan');render()
};
async function renderChoices(){let q=$('searchProduct').value.trim().toLowerCase();if(!q){$('productChoices').innerHTML='';return}let ps=(await products()).filter(p=>p.name.toLowerCase().includes(q)||(p.barcode||'').toLowerCase().includes(q));$('productChoices').innerHTML=ps.slice(0,30).map(p=>`<div class="choice"><div><b>${esc(p.name)}</b><small> • ${money(p.price)}</small></div><button data-add="${p.id}" ${p.stock<1?'disabled':''}>Tambah</button></div>`).join('')||'<p class="empty">Barang tidak ditemukan.</p>'}
async function addById(id){let p=(await products()).find(x=>x.id===Number(id));if(!p)return;if(p.stock<=0){toast('Stok habis');return}let c=cart.find(x=>x.id===p.id);if(c){if(c.qty>=p.stock){toast('Stok tidak cukup');return}c.qty++}else cart.push({...p,qty:1});renderCart()}
function saveSaleDraft(){try{localStorage.setItem('unyilKasirSaleDraft',JSON.stringify({cart,paid:$('paid')?.value||'',paymentMethod}))}catch(e){}}
function restoreSaleDraft(){try{let d=JSON.parse(localStorage.getItem('unyilKasirSaleDraft')||'null');if(d&&Array.isArray(d.cart)){cart=d.cart.filter(x=>x&&Number(x.id)>0&&Number(x.qty)>0);paymentMethod=['Tunai','QRIS','Transfer','Debit','E-Wallet'].includes(d.paymentMethod)?d.paymentMethod:'Tunai';if($('paid'))$('paid').value=d.paid||'';document.querySelectorAll('[data-payment]').forEach(x=>x.classList.toggle('selected',x.dataset.payment===paymentMethod));if($('paymentConfirmWrap'))$('paymentConfirmWrap').hidden=paymentMethod==='Tunai';if($('paid'))$('paid').disabled=paymentMethod!=='Tunai'}}catch(e){cart=[]}}
function renderCart(){$('cartList').innerHTML=cart.length?cart.map(p=>`<div class="line cart-line"><div class="cart-info"><b>${esc(p.name)}</b><small>${money(p.price)} / buah</small><strong>${money(p.qty*p.price)}</strong></div><div class="qty-controls"><button type="button" class="qty-minus" data-qty="${p.id}" data-delta="-1" ${p.qty<=1?'disabled':''}>−</button><input class="qty-value qty-input" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="9" value="${p.qty}" data-qty-input="${p.id}" aria-label="Jumlah ${esc(p.name)}"><button type="button" class="qty-plus" data-qty="${p.id}" data-delta="1" ${p.qty>=p.stock?'disabled':''}>+</button><button type="button" class="qty-delete" data-remove="${p.id}" aria-label="Hapus barang dari keranjang" title="Hapus barang">×</button></div></div>`).join(''):'<div class="empty">Belum ada barang</div>';$('cartTotal').textContent=money(cart.reduce((s,p)=>s+p.qty*p.price,0));calcChange();saveSaleDraft()}
function calcChange(){
let t=cart.reduce((s,p)=>s+p.qty*p.price,0);
if(paymentMethod!=='Tunai')$('paid').value=t||'';
$('paid').disabled=paymentMethod!=='Tunai';
let paid=paymentMethod==='Tunai'?+$('paid').value:t,change=paymentMethod==='Tunai'?Math.max(0,paid-t):0;
$('change').textContent='Kembalian: '+money(change);
if($('calcTotal'))$('calcTotal').textContent=money(t);
if($('calcPaid'))$('calcPaid').textContent=money(paid);
if($('calcChange'))$('calcChange').textContent=money(change);
}
function pressCashKey(v){
try{if(navigator.vibrate)navigator.vibrate(25)}catch(err){}
if(paymentMethod!=='Tunai'){paymentMethod='Tunai';document.querySelectorAll('[data-payment]').forEach(x=>x.classList.toggle('selected',x.dataset.payment==='Tunai'));$('paymentConfirmWrap').hidden=true;$('paymentConfirmed').checked=false;$('paid').disabled=false;}
let current=String($('paid').value||'');
if(v==='clear')current='';
else if(v==='back')current=current.slice(0,-1);
else current+=v;
$('paid').value=current.replace(/^0+(?=\\d)/,'');
calcChange();
}
// Dukungan keyboard fisik PC, termasuk numpad kanan.
document.addEventListener('keydown',e=>{
 const target=e.target;
 if(!target||target.id!=='paid')return;
 let digit='';
 if(/^\\d$/.test(e.key))digit=e.key;
 else if(/^Numpad[0-9]$/.test(e.code))digit=e.code.slice(-1);
 if(digit){
  e.preventDefault();
  pressCashKey(digit);
  $('paid').focus();
  saveSaleDraft();
 }
});
document.querySelectorAll('[data-pad]').forEach(key=>{
key.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();pressCashKey(key.dataset.pad)});
key.disabled=false;
});
document.querySelectorAll('[data-payment]').forEach(b=>b.onclick=()=>{paymentMethod=b.dataset.payment;document.querySelectorAll('[data-payment]').forEach(x=>x.classList.toggle('selected',x===b));$('paymentConfirmWrap').hidden=paymentMethod==='Tunai';$('paymentConfirmed').checked=false;$('paid').placeholder=paymentMethod==='Tunai'?'Uang diterima (Rp)':'Nominal pembayaran';calcChange()});
$('paid').oninput=()=>{calcChange();saveSaleDraft()};$('paid').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('checkout').click()}};$('searchProduct').oninput=renderChoices;$('manageSearch').oninput=async()=>{let q=$('manageSearch').value.toLowerCase();$('productList').innerHTML=(await products()).filter(p=>p.name.toLowerCase().includes(q)||(p.barcode||'').includes(q)).map(p=>`<div class="line"><div><b>${esc(p.name)}</b><small>Kode: ${esc(p.barcode||'-')} • Stok: ${p.stock} • Harga jual: ${money(p.price)}</small></div><div class="product-actions"><button type="button" class="edit-product" data-edit="${p.id}">EDIT</button><button type="button" data-del="${p.id}">Hapus</button></div></div>`).join('')||'<p class="empty">Barang tidak ditemukan.</p>'};
$('addBarcode').onclick=async()=>{let v=$('scanInput').value.trim();if(!v)return;let p=(await products()).find(x=>x.barcode===v);if(!p){toast('Barcode belum terdaftar. Input barang dahulu.');return}prepareKasirAudio();if(p.stock<=0){toast('Stok habis');return}let existing=cart.find(x=>x.id===p.id);if(existing&&existing.qty>=p.stock){toast('Stok tidak cukup');return}await addById(p.id);soundBarcode();$('scanInput').value='';$('scanInput').focus()};$('scanInput').onkeydown=e=>{if(e.key==='Enter')$('addBarcode').click()};
$('cartList').addEventListener('change',e=>{let input=e.target.closest('[data-qty-input]');if(!input)return;let item=cart.find(p=>p.id===Number(input.dataset.qtyInput));if(!item)return;let qty=Math.floor(Number(input.value));if(!Number.isFinite(qty)||qty<1)qty=1;if(qty>item.stock){qty=item.stock;toast('Jumlah melebihi stok');}item.qty=qty;renderCart()});$('cartList').addEventListener('keydown',e=>{if(e.target.matches('[data-qty-input]')&&e.key==='Enter'){e.preventDefault();e.target.blur()}});document.addEventListener('click',async e=>{let a=e.target.closest('[data-add]'),r=e.target.closest('[data-remove]'),q=e.target.closest('[data-qty]'),d=e.target.closest('[data-del]'),sp=e.target.closest('[data-stock-pick]');if(a)addById(a.dataset.add);if(q){let item=cart.find(p=>p.id===Number(q.dataset.qty)),delta=Number(q.dataset.delta);if(item&&delta>0&&item.qty<item.stock)item.qty++;else if(item&&delta<0&&item.qty>1)item.qty--;renderCart()}if(sp)selectStockProduct(sp.dataset.stockPick);if(e.target.id==='stockChange'){selectedStockId=null;$('stockSearch').value='';$('stockSelected').textContent='Pilih barang dari daftar.';renderStockChoices()}if(r){cart=cart.filter(p=>p.id!==Number(r.dataset.remove));renderCart()}let ed=e.target.closest('[data-edit]');if(ed){await editProduct(ed.dataset.edit)}if(d){if(confirm('Hapus barang ini?')){await del('products',Number(d.dataset.del));render()}}});
let stockStream=null,stockScanBusy=false,stockLastCode='',stockLastScanAt=0;
async function toggleStockBarcodeCamera(){
 const btn=$('stockCameraBtn'),video=$('stockScanner');
 if(stockStream){
  stockStream.getTracks().forEach(t=>t.stop());stockStream=null;video.pause();video.srcObject=null;video.hidden=true;btn.textContent='📷 SCAN BARCODE STOK';return;
 }
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast('Kamera tidak tersedia. Buka melalui HTTPS dan izinkan akses kamera.');return}
 try{
  stockStream=await openBarcodeCamera('stockCameraChoice');
  video.srcObject=stockStream;video.hidden=false;await video.play();btn.textContent='TUTUP KAMERA';
  if(!('BarcodeDetector'in window)){toast('Kamera sudah terbuka. Untuk membaca barcode, perbarui Chrome ke versi terbaru.');return}
  const detector=new BarcodeDetector();
  const scanStock=async()=>{
   if(!stockStream||stockScanBusy)return;
   try{
    const codes=await detector.detect(video);
    if(codes.length){
     const code=codes[0].rawValue,now=Date.now();
     if(code!==stockLastCode||now-stockLastScanAt>1800){
      stockLastCode=code;stockLastScanAt=now;
      $('stockSearch').value=code;
      const ps=await products(),p=ps.find(x=>(x.barcode||'').trim().toLowerCase()===code.trim().toLowerCase());
      if(p){await selectStockProduct(p.id);$('stockQty').focus();toast('Barang ditemukan: '+p.name)}
      else{selectedStockId=null;$('stockSelected').textContent='Barcode '+code+' belum terdaftar. Tambahkan barang dahulu di menu Input Barang.';$('stockChoices').innerHTML='<p class="empty">Barang dengan barcode ini belum terdaftar.</p>';toast('Barang belum terdaftar')}
     }
    }
   }catch(err){}
   if(stockStream)requestAnimationFrame(scanStock);
  };
  requestAnimationFrame(scanStock);
 }catch(err){if(stockStream)stockStream.getTracks().forEach(t=>t.stop());stockStream=null;video.hidden=true;btn.textContent='📷 SCAN BARCODE STOK';toast('Kamera gagal dibuka. Periksa izin kamera HP.')}
}
document.addEventListener('click',e=>{
 const btn=e.target.closest&&e.target.closest('#stockCameraBtn');
 if(!btn)return;
 e.preventDefault();e.stopPropagation();toggleStockBarcodeCamera();
},true);
$('stockSearch').oninput=()=>{selectedStockId=null;$('stockSelected').textContent='Pilih barang dari daftar.';renderStockChoices()};
$('stockSearch').onkeydown=async e=>{if(e.key==='Enter'){e.preventDefault();let q=$('stockSearch').value.trim().toLowerCase(),ps=await products(),p=ps.find(x=>(x.barcode||'').toLowerCase()===q)||ps.find(x=>x.name.toLowerCase()===q);if(p)selectStockProduct(p.id);else toast('Barang tidak ditemukan')}}; 
$('stockForm').onsubmit=async e=>{e.preventDefault();let id=selectedStockId,qty=+$('stockQty').value,p=(await products()).find(x=>x.id===id);if(!p){toast('Pilih barang dengan nama atau barcode dahulu');return}if(qty<1)return;p.stock+=qty;await put('products',p);await put('stock',{productId:id,name:p.name,qty,date:new Date().toISOString()});e.target.reset();selectedStockId=null;$('stockSelected').textContent='Belum ada barang dipilih.';toast('Stok '+p.name+' berhasil ditambahkan');render()};
function printReceipt(sale,w=null,forcePrint=false){
let rows=sale.items.map(i=>'<tr><td>'+esc(i.name)+'<br><small>'+i.qty+' x '+money(i.price)+'</small></td><td style="text-align:right">'+money(i.qty*i.price)+'</td></tr>').join('');
let storeName=esc(sale.storeName||getStoreName()),storeAddress=esc(sale.storeAddress||getStoreAddress()),storeLogo=getStoreLogo();
let paper=localStorage.getItem('unyilKasirPrinterPaper')||'driver',paperWidth=paper==='58'?'58mm':paper==='80'?'80mm':'auto';
let pageSize=paper==='f4'?'215.9mm 330.2mm':paper==='driver'?'auto':paperWidth+' auto';
let html='<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Struk '+storeName+'</title><style>body{box-sizing:border-box;font:13px Arial,sans-serif;color:#000;width:'+paperWidth+';max-width:100%;margin:12px auto}h2,p{text-align:center;margin:4px 0}.receipt-logo{display:block;width:auto;height:auto;max-width:38mm;max-height:22mm;object-fit:contain;margin:0 auto 5px}hr{border:0;border-top:1px dashed #000;margin:10px 0}table{width:100%;table-layout:fixed;border-collapse:collapse}td{padding:5px 0;vertical-align:top;overflow-wrap:anywhere}.sum td{font-weight:bold}.center{text-align:center;font-size:11px}@media screen{html,body{min-height:100%;max-width:100%;overflow-x:hidden}body{width:calc(100vw - 16px);max-width:420px;margin:8px auto;padding:8px}h2{font-size:clamp(17px,5vw,22px)}}@media print{html,body{box-sizing:border-box;width:100%;max-width:none;margin:0;padding:0}body{width:100%;min-width:0;padding:0}table{width:100%;max-width:100%;table-layout:fixed}td{box-sizing:border-box;overflow-wrap:anywhere;word-break:break-word}@page{size:'+pageSize+';margin:5mm}}</style></head><body>'+(storeLogo?'<img class="receipt-logo" src="'+storeLogo+'" alt="Logo toko">':'')+'<h2>'+storeName+'</h2>'+(storeAddress?'<p>'+storeAddress+'</p>':'')+'<p>STRUK PEMBELIAN</p><hr><p style="text-align:left">Tanggal: '+new Date(sale.date).toLocaleString('id-ID')+'</p><hr><table>'+rows+'</table><hr><table class="sum"><tr><td>METODE BAYAR</td><td style="text-align:right">'+esc(sale.paymentMethod||'Tunai')+'</td></tr><tr><td>TOTAL</td><td style="text-align:right">'+money(sale.total)+'</td></tr><tr><td>UANG DITERIMA</td><td style="text-align:right">'+money(sale.paid)+'</td></tr><tr><td>KEMBALIAN</td><td style="text-align:right">'+money(sale.change)+'</td></tr></table><hr><p class="center">Barang yang sudah dibeli tidak dapat ditukar<br>Terima kasih sudah berbelanja di toko kami. 🙏</p><script>window.onload=function(){if('+(forcePrint?'true':'false')+'||localStorage.getItem("unyilKasirAutoPrint")!=="false"){setTimeout(function(){window.print()},300)}};<\/script></body></html>';
let nativeApp=!!(window.Capacitor&&typeof window.Capacitor.isNativePlatform==='function'&&window.Capacitor.isNativePlatform());let frame=document.getElementById('unyilReceiptFrame');if(nativeApp){let overlay=document.getElementById('unyilReceiptOverlay');if(!overlay){overlay=document.createElement('div');overlay.id='unyilReceiptOverlay';overlay.style.cssText='position:fixed;inset:0;z-index:99999;background:#f2f4f7;display:flex;flex-direction:column;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);';let bar=document.createElement('div');bar.style.cssText='display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px;background:#fff;border-bottom:1px solid #ddd';bar.innerHTML='<strong style="font:600 16px Arial;color:#111">Struk Pembayaran</strong><span style="display:flex;gap:8px"><button id="unyilReceiptPrint" type="button" style="padding:9px 14px;border:0;border-radius:8px;background:#1769aa;color:white;font-weight:bold">Cetak</button><button id="unyilReceiptClose" type="button" style="padding:9px 14px;border:0;border-radius:8px;background:#e5e7eb;color:#111;font-weight:bold">Tutup</button></span>';overlay.appendChild(bar);document.body.appendChild(overlay);$('unyilReceiptClose').onclick=()=>overlay.remove();$('unyilReceiptPrint').onclick=()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}catch(e){toast('Tidak dapat membuka cetak: '+e.message)}};}if(!frame){frame=document.createElement('iframe');frame.id='unyilReceiptFrame';frame.title='Pratinjau struk';frame.style.cssText='border:0;background:#fff;width:100%;flex:1;min-height:0';overlay.appendChild(frame)}else if(frame.parentNode!==overlay){overlay.appendChild(frame)}html=html.replace('if('+(forcePrint?'true':'false')+'||localStorage.getItem("unyilKasirAutoPrint")!=="false"){setTimeout(function(){window.print()},300)}','if(false){setTimeout(function(){window.print()},300)}');}else{if(!frame){frame=document.createElement('iframe');frame.id='unyilReceiptFrame';frame.title='Cetak struk';frame.style.cssText='position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';document.body.appendChild(frame)}}try{let doc=frame.contentDocument||frame.contentWindow.document;doc.open();doc.write(html);doc.close()}catch(err){toast('Struk tidak dapat dibuka: '+err.message)}
}
$('checkout').onclick=async()=>{
prepareKasirAudio();
if(!cart.length){toast('Keranjang masih kosong');return}
let total=cart.reduce((s,p)=>s+p.qty*p.price,0),paid=paymentMethod==='Tunai'?+$('paid').value:total;
if(paymentMethod==='Tunai'&&paid<total){toast('Uang diterima kurang');return}
if(paymentMethod!=='Tunai'&&!$('paymentConfirmed').checked){toast('Konfirmasi pembayaran sudah diterima dahulu');return}

let ps=await products();
for(let c of cart){let p=ps.find(x=>x.id===c.id);if(!p||p.stock<c.qty){toast('Stok '+c.name+' tidak cukup');return}}
for(let c of cart){let p=ps.find(x=>x.id===c.id);p.stock-=c.qty;await put('products',p)}
let sale={date:new Date().toISOString(),items:cart.map(({id,name,price,cost,qty})=>({id,name,price,cost,qty})),total,paid,change:paymentMethod==='Tunai'?paid-total:0,paymentMethod,storeName:getStoreName(),storeAddress:getStoreAddress()};
await put('sales',sale);
soundPayment();
speakThankYouAfterPayment();
if(sale.change>0)soundChange();
cart=[];$('paid').value='';$('paymentConfirmed').checked=false;$('searchProduct').value='';$('productChoices').innerHTML='';$('scanInput').value='';toast('Transaksi berhasil disimpan. Keranjang dan daftar barang dikosongkan. Menyiapkan struk...');
await render();let lowNow=(await products()).filter(p=>Number(p.stock)<=2);if(lowNow.length)toast('Peringatan: '+lowNow.length+' barang stok tinggal 2 atau kurang');printReceipt(sale,null)
};
async function renderReports(){let ss=(await all('sales')).sort((a,b)=>b.date.localeCompare(a.date)),ts=ss.filter(s=>s.date.slice(0,10)===today());$('todaySales').textContent=money(ts.reduce((a,s)=>a+Number(s.total||0),0));$('todayProfit').textContent=money(ts.reduce((a,s)=>a+s.items.reduce((v,i)=>v+(Number(i.price||0)-Number(i.cost||0))*Number(i.qty||0),0),0));$('todayCount').textContent=ts.length;$('reportMonth').value=$('reportMonth').value||today().slice(0,7);let month=$('reportMonth').value,ms=ss.filter(s=>s.date.slice(0,7)===month),revenue=ms.reduce((a,s)=>a+Number(s.total||0),0),capital=0,qty=0,missingCost=false;ms.forEach(s=>s.items.forEach(i=>{qty+=Number(i.qty||0);if(i.cost===undefined||i.cost===null||i.cost==='')missingCost=true;capital+=Number(i.cost||0)*Number(i.qty||0)}));$('monthRevenue').textContent=money(revenue);$('monthCapital').textContent=money(capital);$('monthProfit').textContent=money(revenue-capital);$('monthCount').textContent=ms.length;$('monthItems').textContent=qty;$('monthNote').textContent=missingCost?'Catatan: ada transaksi lama tanpa data harga beli. Modal dan keuntungan bulan tersebut belum sepenuhnya akurat.':'Modal dihitung dari harga beli yang tersimpan saat transaksi dilakukan.';$('salesHistory').innerHTML=ss.slice(0,40).map(s=>`<div class="line"><div><b>${new Date(s.date).toLocaleString('id-ID')}</b><small>${s.items.map(i=>esc(i.name)+' ×'+i.qty).join(', ')}</small></div><b>${money(s.total)}</b></div>`).join('')||'<p class="empty">Belum ada transaksi.</p>'}
async function renderStock(){let ss=(await all('stock')).sort((a,b)=>b.date.localeCompare(a.date));$('stockHistory').innerHTML=ss.slice(0,30).map(s=>`<div class="line"><div>${esc(s.name)}<small>${new Date(s.date).toLocaleString('id-ID')}</small></div><b>+${s.qty}</b></div>`).join('')||'<p class="empty">Belum ada riwayat stok.</p>'}
$('reportMonth').onchange=renderReports;
$('exportCsv').onclick=async()=>{let ss=await all('sales'),rows=[['Tanggal','Barang','Jumlah','Harga','Total Transaksi']];ss.forEach(s=>s.items.forEach(i=>rows.push([s.date,i.name,i.qty,i.price,s.total])));let csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\n'),a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download='laporan-unyil-kasir.csv';a.click();URL.revokeObjectURL(a.href)};
async function editProduct(id){
 const p=(await products()).find(x=>x.id===Number(id));if(!p)return;
 $('editProductId').value=p.id;$('editName').value=p.name||'';$('editBarcode').value=p.barcode||'';
 $('editCost').value=Number(p.cost||0);$('editPrice').value=Number(p.price||0);$('editStock').value=Number(p.stock||0);
 $('editPhoto').value='';const preview=$('editPhotoPreview');
 preview.innerHTML=p.photo?'<img alt="Foto barang saat ini" src="'+p.photo+'">':'';
 preview.hidden=!p.photo;
 $('editProductPanel').hidden=false;
 $('editProductPanel').scrollIntoView({behavior:'smooth',block:'start'});
 $('editName').focus();
}
$('editPhoto').onchange=async()=>{
 const file=$('editPhoto').files?.[0],box=$('editPhotoPreview');
 if(!file)return;
 try{const photo=await readProductPhoto(file);box.innerHTML='<img alt="Pratinjau foto barang" src="'+photo+'">';box.hidden=false}
 catch(err){$('editPhoto').value='';toast(err.message||'Foto gagal diproses')}
};
$('cancelEditProduct').onclick=()=>{$('editProductForm').reset();$('editProductPanel').hidden=true;$('editPhotoPreview').hidden=true;$('editPhotoPreview').innerHTML=''};
$('editProductForm').onsubmit=async e=>{
 e.preventDefault();const id=Number($('editProductId').value),ps=await products(),p=ps.find(x=>x.id===id);if(!p)return;
 const name=$('editName').value.trim(),barcode=$('editBarcode').value.trim();
 const cost=Number($('editCost').value),price=Number($('editPrice').value),stock=Number($('editStock').value);
 if(!name){toast('Nama barang tidak boleh kosong');return}
 if(!Number.isFinite(cost)||cost<0||!Number.isFinite(price)||price<0||!Number.isFinite(stock)||stock<0){toast('Harga dan stok harus angka 0 atau lebih');return}
 if(barcode&&ps.some(x=>x.id!==p.id&&(x.barcode||'').trim().toLowerCase()===barcode.toLowerCase())){toast('Barcode sudah dipakai barang lain');return}
 try{const file=$('editPhoto').files?.[0];if(file)p.photo=await readProductPhoto(file)}catch(err){toast(err.message||'Foto gagal diproses');return}
 Object.assign(p,{name,barcode,cost,price,stock});
 await put('products',p);$('editProductPanel').hidden=true;$('editProductForm').reset();$('editPhotoPreview').hidden=true;$('editPhotoPreview').innerHTML='';
 toast('Data barang berhasil diperbarui');await render();
};
// Tab navigation is handled by window.unyilShowPage in index.html.
let saleLastCode='',saleLastScanAt=0,saleScanBusy=false,saleBarcodeAbsentSince=0;
async function toggleSaleBarcodeCamera(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;$('scanner').pause();$('scanner').srcObject=null;$('scanner').hidden=true;$('cameraBtn').textContent='Kamera';saleLastCode='';saleBarcodeAbsentSince=0;return}if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast('Kamera tidak tersedia. Buka link HTTPS di Chrome dan izinkan akses kamera.');return}try{let v=$('scanner');v.hidden=false;stream=await openBarcodeCamera('saleCameraChoice');v.srcObject=stream;await v.play();$('cameraBtn').textContent='Tutup kamera';if(!('BarcodeDetector'in window)){toast('Kamera terbuka, tetapi browser belum mendukung pembacaan barcode. Perbarui Chrome.');return}let detector=new BarcodeDetector();let scan=async()=>{if(!stream)return;try{let codes=await detector.detect(v);if(codes.length){saleBarcodeAbsentSince=0;let code=codes[0].rawValue;if(code!==saleLastCode&&!saleScanBusy){saleLastCode=code;saleLastScanAt=Date.now();saleScanBusy=true;$('scanInput').value=code;$('addBarcode').click();setTimeout(()=>{saleScanBusy=false},350)}}else if(saleLastCode){if(!saleBarcodeAbsentSince)saleBarcodeAbsentSince=Date.now();else if(Date.now()-saleBarcodeAbsentSince>=700){saleLastCode='';saleBarcodeAbsentSince=0}}}catch{}if(stream)requestAnimationFrame(scan)};scan()}catch(err){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('scanner').hidden=true;$('cameraBtn').textContent='Kamera';toast('Kamera gagal dibuka: '+(err?.message||'periksa izin kamera Chrome'));}}

document.addEventListener('click',e=>{const btn=e.target.closest&&e.target.closest('#cameraBtn');if(!btn)return;e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();toggleSaleBarcodeCamera();},true);
refreshBarcodeCameraChoices();$('storeName').value=getStoreName();$('storeAddress').value=getStoreAddress();$('storeNameTop').value=getStoreName();
function showStoreLogo(){const img=$('storeLogoPreview');if(!img)return;const logo=getStoreLogo();img.src=logo;img.hidden=!logo;img.style.display=logo?'block':'none'}
showStoreLogo();
$('storeLogoFile').onchange=()=>{const file=$('storeLogoFile').files&&$('storeLogoFile').files[0];if(!file)return;if(!file.type.startsWith('image/')){toast('Pilih file gambar untuk logo');return}const reader=new FileReader();reader.onload=()=>{const source=new Image();source.onload=()=>{try{const scale=Math.min(1,480/Math.max(source.width,source.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',0.82);localStorage.setItem('unyilKasirStoreLogo',data);showStoreLogo();toast('Logo toko berhasil disimpan')}catch(err){toast('Logo gagal disimpan. Coba gambar yang lebih kecil.')}};source.onerror=()=>toast('Gambar logo tidak bisa dibaca');source.src=reader.result};reader.onerror=()=>toast('Gagal membaca gambar logo');reader.readAsDataURL(file)};
$('removeStoreLogo').onclick=()=>{localStorage.removeItem('unyilKasirStoreLogo');$('storeLogoFile').value='';showStoreLogo();toast('Logo struk dihapus')};$('storeNameTop').onchange=()=>{let name=$('storeNameTop').value.trim()||'UNYIL PRINTING';$('storeNameTop').value=name;$('storeName').value=name;localStorage.setItem('unyilKasirStoreName',name);toast('Nama toko berhasil diganti')};loadPrinterSettings();
let activeUsbPrinter=null;
let activeBluetoothPrinter=null;
function setDetectedPrinter(name,value){
 const select=$('detectedPrinterSelect');if(!select)return;
 const old=select.value;select.innerHTML='';
 const empty=document.createElement('option');empty.value='';empty.textContent='Belum ada printer terdeteksi';select.appendChild(empty);
 if(name){const option=document.createElement('option');option.value=value||name;option.textContent=name;select.appendChild(option);select.value=option.value;localStorage.setItem('unyilKasirDetectedPrinter',name)}else{localStorage.removeItem('unyilKasirDetectedPrinter')}
}
function showDetectedPrinter(message,connected){
 $('printerDetected').textContent=message;
 const badge=$('printerBadge');
 if(badge){badge.textContent=connected?'● PRINTER TERDETEKSI':'● PRINTER BELUM TERVERIFIKASI';badge.className='printer-badge '+(connected?'pending':'offline');}
}
async function refreshPrinterDetection(){
 let devices=[];
 try{if(navigator.usb){const usb=await navigator.usb.getDevices();usb.forEach(d=>devices.push('USB '+(d.productName||'Printer USB')))}}catch(e){}
 try{if(navigator.bluetooth&&navigator.bluetooth.getDevices){const bt=await navigator.bluetooth.getDevices();bt.forEach(d=>devices.push('Bluetooth '+(d.name||'Perangkat Bluetooth')))}}catch(e){}
 if(devices.length){setDetectedPrinter(devices[0],devices[0]);showDetectedPrinter('Perangkat diizinkan browser: '+devices.join(', ')+'. Perangkat ditemukan, belum tentu mendukung cetak struk.',true)}
 else{setDetectedPrinter('','');showDetectedPrinter('Belum ada printer yang diizinkan/ditemukan. Tekan DETEKSI USB atau DETEKSI BLUETOOTH.',false)}
}
async function detectUsbPrinter(){
 if(!navigator.usb){showDetectedPrinter('Browser/perangkat ini tidak mendukung deteksi USB WebUSB. Gunakan layanan cetak sistem atau aplikasi native.',false);return}
 try{activeUsbPrinter=await navigator.usb.requestDevice({filters:[]});setDetectedPrinter('USB • '+(activeUsbPrinter.productName||'Printer USB'),'usb');showDetectedPrinter('USB terpilih: '+(activeUsbPrinter.productName||'Printer USB')+'. Perangkat terdeteksi, protokol cetak belum diuji.',true);activeUsbPrinter.addEventListener('disconnect',()=>{activeUsbPrinter=null;refreshPrinterDetection()},{once:true});}
 catch(e){if(e.name!=='NotFoundError')showDetectedPrinter('Deteksi USB gagal: '+e.message,false);}
}
async function detectBluetoothPrinter(){
 if(!navigator.bluetooth){showDetectedPrinter('Browser ini tidak mendukung Web Bluetooth. Coba Chrome Android/komputer yang kompatibel.',false);return}
 try{activeBluetoothPrinter=await navigator.bluetooth.requestDevice({acceptAllDevices:true});setDetectedPrinter('Bluetooth • '+(activeBluetoothPrinter.name||'Perangkat Bluetooth'),'bluetooth');showDetectedPrinter('Bluetooth terpilih: '+(activeBluetoothPrinter.name||'Perangkat Bluetooth')+'. Deteksi berhasil; cetak struk langsung belum tentu didukung.',true);activeBluetoothPrinter.addEventListener('gattserverdisconnected',()=>{activeBluetoothPrinter=null;refreshPrinterDetection()},{once:true});}
 catch(e){if(e.name!=='NotFoundError')showDetectedPrinter('Deteksi Bluetooth gagal: '+e.message,false);}
}
$('detectUsb').onclick=detectUsbPrinter;
$('detectBluetooth').onclick=detectBluetoothPrinter;
function updatePrinterBadge(){
 const el=$('printerBadge');if(!el)return;
 refreshPrinterDetection();
}
$('printerQuick').onclick=()=>{if(typeof window.unyilShowPage==='function')window.unyilShowPage('pengaturan')};
function loadPrinterSettings(){
 $('printerConnection').value=localStorage.getItem('unyilKasirPrinterConnection')||'system';
 const savedPrinter=localStorage.getItem('unyilKasirDetectedPrinter');if(savedPrinter)setDetectedPrinter(savedPrinter,savedPrinter);
 $('printerPaper').value=localStorage.getItem('unyilKasirPrinterPaper')||'driver';
 $('autoPrint').checked=localStorage.getItem('unyilKasirAutoPrint')!=='false';
 $('printerStatus').textContent=localStorage.getItem('unyilKasirPrinterSaved')==='yes'?'Pengaturan tersimpan. Gunakan printer bawaan perangkat untuk mencetak.':'Pengaturan printer belum disimpan.';
 updatePrinterHelp();
 refreshPrinterDetection();
}
function updatePrinterHelp(){
 let type=$('printerConnection').value;
 $('printerHelp').textContent=type==='system'?'Pilih printer USB atau Bluetooth yang sudah dipasang sebagai printer bawaan di pengaturan perangkat.':type==='usb'?'Sambungkan printer melalui kabel USB/OTG dan pasang driver atau layanan cetak perangkat terlebih dahulu.':'Pasangkan printer Bluetooth melalui pengaturan Bluetooth perangkat, lalu pilih sebagai printer bawaan/layanan cetak.';
}
$('printerConnection').onchange=updatePrinterHelp;
$('savePrinter').onclick=()=>{
 localStorage.setItem('unyilKasirPrinterConnection',$('printerConnection').value);
 localStorage.setItem('unyilKasirPrinterPaper',$('printerPaper').value);
 localStorage.setItem('unyilKasirAutoPrint',$('autoPrint').checked?'true':'false');
 localStorage.setItem('unyilKasirPrinterSaved','yes');
 $('printerStatus').textContent='Pengaturan tersimpan. Koneksi fisik printer belum dapat diverifikasi oleh versi web.';
 updatePrinterBadge();
 toast('Pengaturan printer disimpan');
};
$('testPrint').onclick=()=>{
 let sample={date:new Date().toISOString(),items:[{name:'TES CETAK UNYIL KASIR',qty:1,price:1000}],total:1000,paid:1000,change:0,paymentMethod:'TES',storeName:getStoreName(),storeAddress:getStoreAddress()};
 printReceipt(sample,null,true);
};

$('storeForm').onsubmit=e=>{e.preventDefault();localStorage.setItem('unyilKasirStoreName',$('storeName').value.trim()||'UNYIL PRINTING');$('storeNameTop').value=getStoreName();localStorage.setItem('unyilKasirStoreAddress',$('storeAddress').value.trim());toast('Identitas toko untuk struk berhasil disimpan')};
let networkCheckRunning=false;
async function checkRealNetwork(){
 if(networkCheckRunning)return;
 networkCheckRunning=true;
 const badge=$('net');
 try{
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),6000);
  try{
   const response=await fetch('./index.html?networkcheck='+Date.now(),{method:'GET',cache:'no-store',signal:controller.signal});
   if(!response.ok)throw new Error('Koneksi server gagal');
   badge.textContent='ONLINE';
  }finally{clearTimeout(timeout)}
 }catch(error){
  badge.textContent='OFFLINE SIAP';
 }finally{networkCheckRunning=false}
}
window.addEventListener('online',checkRealNetwork);
window.addEventListener('offline',checkRealNetwork);
updateTodayDate();setInterval(updateTodayDate,60000);setInterval(checkRealNetwork,30000);
window.addEventListener('pagehide',saveSaleDraft);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveSaleDraft()});
(async()=>{await openDB();window.unyilDbReadyFlag=true;window.dispatchEvent(new Event('unyilDbReady'));restoreSaleDraft();await checkRealNetwork();await render();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})})().catch(e=>toast('Database gagal dibuka: '+e.message));