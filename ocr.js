// Baca screenshot broker summary Stockbit (tampilan Net) di HP, tanpa mengetik.
const angka=(t,u)=>parseFloat(t.replace(/\//g,'7').replace(',','.'))*({B:1e9,M:1e6,K:1e3}[u]||1);
function bacaTeks(teks){
  const kode=(teks.match(/(?:^|\s)([A-Z]{4})\s+(\d[\d.]*)\s/m)||[]);
  const tgl=teks.match(/\d{1,2}\s*[A-Za-z]{3}\s*\d{2}\s*-\s*\d{1,2}\s*[A-Za-z]{3}\s*\d{2}/);
  const re=/^\W*([A-Z]{2})\s+([\d,./]+)([BM])\s+([\d,./]+)\s?(K?)\D*?\s([\d,./]+K?)\s+([\d/]+)\D*?\s([A-Z]{2})\s+([\d,./]+)\s?([BM])/;
  // posisi baris dihitung dari judul tabel, supaya baris yang terlewat ketahuan
  const semua=teks.split('\n').filter(l=>l.trim()), h=semua.findIndex(l=>/B\W?\s?(lot|avg|Freq)/i.test(l));
  const baris=[];
  for(const [i,l] of (h<0?[]:semua.slice(h+1)).entries()){
    const m=l.match(re); if(!m) continue;
    const val=angka(m[2],m[3]), avg=angka(m[7]);
    let lot=angka(m[4],m[5]), hitung=lot*100*avg;
    // koma desimal sering hilang: cocokkan lot dengan nilai = lot x 100 x harga
    for(const k of [10,.1]) if(Math.abs(lot/k*100*avg-val)<Math.abs(hitung-val)) hitung=lot/k*100*avg;
    const cocok=Math.abs(hitung-val)/val<.12;
    baris[i]=({by:m[1],beli:cocok&&/[,.]/.test(m[2])?val:hitung,avg,cocok,sl:m[8],jual:0});
  }
  return {kode:kode[1],harga:kode[2]?+kode[2].replace(/\./g,''):0,periode:tgl?tgl[0]:'',baris};
}
// kolom S.val dibaca sendiri: angka per baris, wajib berkoma
function bacaKolom(teks){
  const semua=teks.split('\n').filter(l=>l.trim()), h=semua.findIndex(l=>/val/i.test(l));
  return (h<0?[]:semua.slice(h+1)).map(l=>{const m=l.match(/(\d+[,.]\d)\s?([BM])/);return m?angka(m[1],m[2]):0});
}
// gabungkan beberapa kali baca: tiap posisi diisi oleh bacaan yang lolos cek
function gabung(hasil){
  const d={kode:'',harga:0,periode:'',baris:[]};
  for(const x of hasil){
    for(const k of ['kode','harga','periode']) d[k]=d[k]||x[k];
    x.baris.forEach((b,i)=>{if(b.cocok&&!d.baris[i]) d.baris[i]=b;});
  }
  return d;
}
function ringkasBroker(d,jual){
  const t=[0,1,2].map(i=>d.baris[i]);
  if(!t.every((x,i)=>x&&x.cocok&&jual[i])) return {valid:false};
  t.forEach((x,i)=>x.jual=jual[i]);
  const sum=k=>t.reduce((a,x)=>a+x[k],0);
  return {nb:sum('beli')/1e9,ns:sum('jual')/1e9,avg:sum('beli')/t.reduce((a,x)=>a+x.beli/x.avg,0),
    valid:t[0].jual<=d.baris.reduce((a,x)=>a+x.beli,0)&&t[0].jual*1.001>=t[1].jual&&t[1].jual*1.001>=t[2].jual};
}
if(typeof document!=='undefined') (()=>{
  const $=id=>document.getElementById(id), buat=(t,x)=>{const e=document.createElement(t);e.textContent=x||'';return e};
  const kotak=buat('section'), lbl=buat('label','Upload screenshot broker summary Stockbit (mode Net), pembaca v3'), file=buat('input'), info=buat('div');
  file.type='file';file.accept='image/*';lbl.append(file);kotak.append(lbl,info);
  $('kode').closest('section').before(kotak);
  const kosong=()=>['nb','ns','avg'].forEach(i=>$(i).value='');
  $('kode').addEventListener('input',()=>{kosong();info.replaceChildren()});
  const muat=()=>window.Tesseract?Promise.resolve():new Promise((ok,no)=>{const s=buat('script');
    s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js';s.onload=ok;s.onerror=no;document.head.append(s)});
  async function olah(f,skala,batas,kiri=0){ // teks merah/ungu di latar gelap -> hitam di latar putih
    const img=await createImageBitmap(f), s=Math.min(skala,3000/img.width*skala/4), c=buat('canvas');
    c.width=img.width*(1-kiri)*s;c.height=img.height*s;const x=c.getContext('2d');x.drawImage(img,-img.width*kiri*s,0,img.width*s,c.height);
    const d=x.getImageData(0,0,c.width,c.height),p=d.data;
    for(let i=0;i<p.length;i+=4) {const v=255-Math.max(p[i],p[i+1],p[i+2]);p[i]=p[i+1]=p[i+2]=batas?(v>batas?255:0):v}
    x.putImageData(d,0,0);return c;
  }
  file.onchange=async()=>{
    if(!file.files[0])return; kosong(); $('out').replaceChildren(); $('kode').value='';
    info.replaceChildren(buat('p','Membaca gambar, bisa sampai 1 menit saat pertama kali…'));
    try{
      await muat(); const w=await Tesseract.createWorker('eng'); await w.setParameters({tessedit_pageseg_mode:'6'});
      let jual=[];
      for(const skala of [4,3]){
        const {data}=await w.recognize(await olah(file.files[0],skala,0,.83));
        jual=bacaKolom(data.text); if(jual[0]&&jual[1]&&jual[2]) break;
      }
      const hasil=[]; let d,r;
      for(const [skala,batas] of [[4],[3],[4,165],[3,165]]){
        const {data}=await w.recognize(await olah(file.files[0],skala,batas));
        hasil.push(bacaTeks(data.text)); d=gabung(hasil); r=ringkasBroker(d,jual);
        if(d.kode&&r.valid) break;
      }
      await w.terminate();
      if(!d.kode||!r.valid) throw Error('Gambar tidak terbaca dengan yakin, jadi tidak dipakai. Gunakan screenshot utuh: kode saham dan minimal 3 baris broker terlihat.');
      const t=buat('table');
      d.baris.slice(0,3).forEach(b=>{const tr=buat('tr');tr.append(buat('td',`Beli ${b.by} ${(b.beli/1e9).toFixed(2)} M, rata-rata ${b.avg}`),buat('td',`Jual ${b.sl} ${(b.jual/1e9).toFixed(2)} M`));t.append(tr)});
      info.replaceChildren(buat('p',`Terbaca: ${d.kode} ${d.harga}, ${d.periode||'periode tidak terbaca'}. Bandingkan dengan gambar Anda.`),t);
      $('kode').value=d.kode;$('nb').value=r.nb.toFixed(2);$('ns').value=r.ns.toFixed(2);$('avg').value=Math.round(r.avg);
      await $('go').onclick();
    }catch(e){kosong();info.replaceChildren(buat('p',e.message||'Pembaca gambar gagal dimuat. Cek koneksi.'))}
    file.value='';
  };
})();
