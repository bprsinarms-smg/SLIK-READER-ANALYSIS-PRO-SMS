/* SLIK Reader & Analysis Pro - local-first prototype v1.1.0 */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const STORE = "slik-reader-pro-v3";
  let docs = loadDocs();
  let deferredInstall = null;
  const PDFJS_SOURCES = [
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js"
  ];
  const PDFJS_WORKERS = [
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js"
  ];
  async function ensurePdfJs(){
    if(window.pdfjsLib) return window.pdfjsLib;
    for(const src of PDFJS_SOURCES){
      try{
        await new Promise((resolve,reject)=>{
          const s=document.createElement("script");
          s.src=src; s.onload=resolve; s.onerror=()=>reject(new Error("Gagal memuat "+src));
          document.head.appendChild(s);
        });
        if(window.pdfjsLib) break;
      }catch(err){ console.warn(err); }
    }
    if(!window.pdfjsLib) throw new Error("Library PDF.js tidak berhasil dimuat. Pastikan internet aktif saat pertama kali membuka aplikasi, lalu muat ulang halaman.");
    return window.pdfjsLib;
  }
  function setPdfWorker(lib, index=0){
    try{ lib.GlobalWorkerOptions.workerSrc=PDFJS_WORKERS[index] || PDFJS_WORKERS[0]; }catch(e){}
  }

  function loadDocs(){ try{return JSON.parse(localStorage.getItem(STORE)||"[]")}catch{return []} }
  function saveDocs(){ localStorage.setItem(STORE, JSON.stringify(docs)); renderAll(); }
  function money(n){ return new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n)||0); }
  function num(n){ return new Intl.NumberFormat("id-ID").format(Number(n)||0); }
  function toast(msg){ const el=$("#toast"); el.textContent=msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2800); }
  function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function go(view){ $$(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+view)); $$(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.view===view)); const map={dashboard:"Dashboard",upload:"Upload PDF SLIK",facilities:"Data Fasilitas Kredit",collection:"Analisis Collection",compare:"Perbandingan SLIK",reports:"Export Laporan"}; $("#pageTitle").textContent=map[view]||"Dashboard"; $("#sidebar").classList.remove("open"); }
  $$(".nav-link").forEach(b=>b.addEventListener("click",()=>go(b.dataset.view)));
  $$("[data-go]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.go)));
  $("#menuBtn").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));

  function parseMoney(s){
    if(!s)return null;
    let x=String(s).replace(/[^\d,.-]/g,"").trim();
    if(!x)return null;
    // Indonesian SLIK amounts normally use dot as thousands separator.
    if(x.includes(",") && x.includes(".")) x=x.replace(/\./g,"").replace(",",".");
    else if(x.includes(",")) x=x.replace(",",".");
    else x=x.replace(/\./g,"");
    const n=Number(x); return Number.isFinite(n)?n:null;
  }
  function findValue(text, patterns){
    for(const p of patterns){const m=text.match(p);if(m&&m[1])return m[1].trim();}
    return "";
  }
  function normalizeKol(raw){
    if(!raw)return null;
    const m=String(raw).match(/(?:kol(?:ektibilitas)?\.?\s*)?([1-5])(?:\s*[-–:]|\b)/i);
    if(m)return Number(m[1]);
    const t=String(raw).toLowerCase();
    if(t.includes("lancar"))return 1;if(t.includes("dalam perhatian"))return 2;
    if(t.includes("kurang lancar"))return 3;if(t.includes("diragukan"))return 4;if(t.includes("macet"))return 5;
    return null;
  }
  function reconstructPageLines(items){
    // Rebuild lines using PDF text coordinates instead of concatenating every text fragment.
    const positioned = items.filter(x => x.str && x.str.trim()).map(x => ({
      text:x.str.trim(),
      x:Number(x.transform?.[4] || 0),
      y:Number(x.transform?.[5] || 0),
      width:Number(x.width || 0)
    }));
    positioned.sort((a,b)=>Math.abs(b.y-a.y)>2 ? b.y-a.y : a.x-b.x);
    const lines=[];
    for(const item of positioned){
      let line=lines.find(l=>Math.abs(l.y-item.y)<=2.5);
      if(!line){line={y:item.y,items:[]};lines.push(line);}
      line.items.push(item);
    }
    lines.sort((a,b)=>b.y-a.y);
    return lines.map(line=>{
      line.items.sort((a,b)=>a.x-b.x);
      let out="", prev=null;
      for(const item of line.items){
        if(prev){
          const gap=item.x-(prev.x+prev.width);
          out+=(gap>18?"  ":gap>2.5?" ":"");
        }
        out+=item.text;
        prev=item;
      }
      return out.trim();
    }).filter(Boolean).join("\n");
  }
  async function extractPdf(file, onProgress){
    const lib=await ensurePdfJs();
    const data=new Uint8Array(await file.arrayBuffer());
    let pdf, lastError;
    for(let attempt=0;attempt<3;attempt++){
      try{
        setPdfWorker(lib, attempt===1?1:0);
        pdf=await lib.getDocument({
          data,
          isEvalSupported:false,
          useWorkerFetch:false,
          disableWorker:attempt===2
        }).promise;
        break;
      }catch(err){
        lastError=err;
        if(attempt===2) throw new Error("PDF tidak dapat dibuka. File mungkin rusak, terenkripsi, atau formatnya tidak didukung. Detail: "+(err?.message||"kesalahan PDF"));
      }
    }
    let full="";
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      const content=await page.getTextContent({includeMarkedContent:false});
      const text=reconstructPageLines(content.items);
      full+=`\n\n[HALAMAN ${i}]\n${text}`;
      onProgress(i/pdf.numPages);
    }
    if(!full.replace(/\\[HALAMAN \\d+\\]/g,"").trim()){
      throw new Error("PDF terbuka, tetapi tidak ditemukan teks yang bisa diekstrak. Kemungkinan PDF berupa hasil scan/gambar; versi ini belum menjalankan OCR.");
    }
    return {text:full,pages:pdf.numPages};
  }

  const FIELD_LABELS = [
    "Frekuensi Perpanjangan Kredit/Pembiayaan","Realisasi/Pencairan Bulan Berjalan","Nilai dalam Mata Uang Asal",
    "Tanggal Restrukturisasi Akhir","Jenis Suku Bunga/Imbalan","Jumlah Hari Tunggakan",
    "Tanggal Akad Awal","Tanggal Akad Akhir","Tanggal Awal Kredit","Tanggal Jatuh Tempo",
    "Tanggal Kondisi","Tanggal Macet","Tanggal Mulai","Frekuensi Restrukturisasi",
    "Frekuensi Tunggakan","Kredit Program Pemerintah","Kab/Kota Lokasi Proyek",
    "Sektor Ekonomi","Jenis Kredit/Pembiayaan","Sifat Kredit/Pembiayaan",
    "Akad Kredit/Pembiayaan","Kategori Debitur","Jenis Penggunaan","Suku Bunga/Imbalan",
    "Tunggakan Pokok","Tunggakan Bunga","Plafon Awal","Plafon","Sebab Macet",
    "Cara Restrukturisasi","Kondisi","Denda","Valuta","Keterangan","No Akad Awal",
    "No Akad Akhir","Kualitas","Nilai Proyek"
  ].sort((a,b)=>b.length-a.length);

  function cleanFieldValue(v){
    return String(v||"").replace(/\s+/g," ").replace(/^[\s:|–-]+|[\s|]+$/g,"").trim();
  }
  function getFieldValue(block,label){
    const lines=String(block||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const lower=label.toLowerCase();
    for(let i=0;i<lines.length;i++){
      const line=lines[i], low=line.toLowerCase();
      let positions=[], pos=low.indexOf(lower);
      while(pos>=0){positions.push(pos);pos=low.indexOf(lower,pos+1);}
      for(const at of positions){
        if(label==="Plafon" && /^\s+Awal\b/i.test(line.slice(at+label.length))) continue;
        let rest=line.slice(at+label.length),cut=rest.length;
        for(const other of FIELD_LABELS){
          if(other.toLowerCase()===lower) continue;
          const j=rest.toLowerCase().indexOf(other.toLowerCase());
          if(j>=0 && j<cut) cut=j;
        }
        let value=cleanFieldValue(rest.slice(0,cut));
        // Extend wrapped values only with the portion before the next recognized field label.
        for(let j=i+1;j<Math.min(lines.length,i+3);j++){
          let next=lines[j];
          if(/^(?:nomor laporan|posisi data terakhir|halaman \d+)/i.test(next)) break;
          let nextCut=next.length;
          for(const other of FIELD_LABELS){
            const q=next.toLowerCase().indexOf(other.toLowerCase());
            if(q>=0 && q<nextCut) nextCut=q;
          }
          const continuation=cleanFieldValue(next.slice(0,nextCut));
          if(continuation && !/^(?:Agunan|Penjamin|Kredit\/Pembiayaan|Irrevocable L\/C|Garansi Yang Diberikan|Fasilitas Lain)$/i.test(continuation)){
            if(value) value=cleanFieldValue(value+" "+continuation);
            else value=continuation;
          }
          if(nextCut<next.length || FIELD_LABELS.some(x=>next.toLowerCase().startsWith(x.toLowerCase()))) break;
          if(!continuation) break;
        }
        if(value) return value;
      }
    }
    return "";
  }
  function parseMonthlyHistory(block){
    const months=["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agt","Sep","Okt","Nov","Des"], out=[];
    const lines=String(block||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    for(const yy of ["25","26"]){
      const h=lines.findIndex(x=>new RegExp("Jan\\s*"+yy).test(x));
      let pairs=[];
      const nextYearHeader=yy==="25"?lines.findIndex((x,i)=>i>h&&/Jan\s*26/.test(x)):-1;
      const scanEnd=nextYearHeader>h?nextYearHeader:Math.min(lines.length,h+6);
      for(let j=h+1;j<Math.min(scanEnd,h+6);j++){
        if(/No Rekening/.test(lines[j])) break;
        const matches=[...lines[j].matchAll(/(?:^|\s)([1-5])\s+(\d{1,4})(?=\s|$)/g)];
        if(matches.length>=2){pairs=matches.flatMap(m=>[Number(m[1]),Number(m[2])]);break;}
      }
      for(let m=0;m<12;m++){
        const k=pairs[m*2],days=pairs[m*2+1];
        out.push({bulan:months[m]+" "+yy,kol:Number.isFinite(k)?k:null,hari:Number.isFinite(days)?days:null});
      }
    }
    return out;
  }
  function parseLenderHeader(block){
    const lines=String(block||"").split(/\r?\n/);
    const line=lines.find(x=>/\b\d{3,6}\s*-\s*/.test(x)&&/Rp\s*[\d.,]+/.test(x));
    if(!line) return {bank:"",cabang:"",bakiHeader:null,tanggalUpdate:""};
    const codeAt=line.search(/\b\d{3,6}\s*-\s*/);
    const rpAt=line.indexOf("Rp",codeAt);
    const left=line.slice(codeAt,rpAt).trim();
    const parts=left.split(/\s{2,}/).map(cleanFieldValue).filter(Boolean);
    const amount=(line.slice(rpAt).match(/Rp\s*([\d.,]+)/)||[])[1];
    const date=(line.match(/\b\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+\d{4}\b/i)||[])[0]||"";
    return {bank:parts[0]||left,cabang:parts[1]||"",bakiHeader:parseMoney(amount),tanggalUpdate:date};
  }
  function parseFacilityPage(block,pageNo){
    const head=parseLenderHeader(block);
    if(!head.bank) return null;
    const q=(String(block).match(/Kualitas\s+([1-5])\s*-\s*(Lancar|Dalam Perhatian Khusus|Kurang Lancar|Diragukan|Macet)/i)||[]);
    const get=(label)=>getFieldValue(block,label);
    const moneyField=(label)=>parseMoney(get(label));
    const f={
      page:pageNo,bank:head.bank,cabang:head.cabang,baki:head.bakiHeader,tanggalUpdate:head.tanggalUpdate,
      noRekening:get("No Rekening"),kualitas:q[0]?Number(q[1]):null,kol:q[0]?Number(q[1]):null,
      kualitasText:q[2]||"",hari:moneyField("Jumlah Hari Tunggakan"),
      sifat:get("Sifat Kredit/Pembiayaan"),jenis:get("Jenis Kredit/Pembiayaan"),akad:get("Akad Kredit/Pembiayaan"),
      frekuensiPerpanjangan:get("Frekuensi Perpanjangan Kredit/Pembiayaan") || ((String(block).match(/Frekuensi Perpanjangan Kredit\/\s*Pembiayaan\s+(\d+)/i)||[])[1]||""),
      noAkadAwal:get("No Akad Awal"),tanggalAkadAwal:get("Tanggal Akad Awal"),
      noAkadAkhir:get("No Akad Akhir"),tanggalAkadAkhir:get("Tanggal Akad Akhir"),
      tanggalAwalKredit:get("Tanggal Awal Kredit"),tanggalMulai:get("Tanggal Mulai"),tanggalJatuhTempo:get("Tanggal Jatuh Tempo"),
      kategoriDebitur:get("Kategori Debitur"),penggunaan:get("Jenis Penggunaan"),sektorEkonomi:get("Sektor Ekonomi"),
      kreditProgram:get("Kredit Program Pemerintah"),lokasiProyek:get("Kab/Kota Lokasi Proyek"),valuta:get("Valuta"),
      sukuBunga:get("Suku Bunga/Imbalan"),plafonAwal:moneyField("Plafon Awal"),plafon:(moneyField("Plafon") ?? parseMoney((String(block).match(/\bPlafon\s+(?!Awal\b)(?:Rp\s*)?([\d.,]+)/i)||[])[1])),
      realisasi:moneyField("Realisasi/Pencairan Bulan Berjalan"),tunggakanPokok:moneyField("Tunggakan Pokok"),
      tunggakanBunga:moneyField("Tunggakan Bunga"),frekuensiTunggakan:moneyField("Frekuensi Tunggakan"),
      denda:moneyField("Denda"),sebabMacet:get("Sebab Macet"),tanggalMacet:get("Tanggal Macet"),
      frekuensiRestrukturisasi:moneyField("Frekuensi Restrukturisasi"),
      tanggalRestrukturisasiAkhir:get("Tanggal Restrukturisasi Akhir"),
      caraRestrukturisasi:get("Cara Restrukturisasi"),kondisi:get("Kondisi"),tanggalKondisi:get("Tanggal Kondisi"),
      jenisSukuBunga:get("Jenis Suku Bunga/Imbalan"),keterangan:get("Keterangan"),
      riwayatBulanan:parseMonthlyHistory(block),sourceText:String(block).slice(0,9000)
    };
    f.tunggakan=(f.tunggakanPokok||0)+(f.tunggakanBunga||0)+(f.denda||0);
    f.status=f.kondisi||"Perlu verifikasi";
    f.collectionFlag=(f.kol>=2||f.hari>0||/dihapusbukukan|macet/i.test(f.kondisi));
    return f;
  }
  function parseSummary(block){
    const lines=String(block||"").split(/\r?\n/);
    const pick=(label)=>{
      const line=lines.find(x=>x.toLowerCase().includes(label.toLowerCase()));
      if(!line)return null;
      const vals=(line.match(/(?:Rp\s*)?[\d.]+,\d{2}/g)||[]).map(parseMoney);
      return vals;
    };
    const p=pick("Plafon Efektif"),b=pick("Baki Debet");
    const lenderLine=lines.find(x=>/Jumlah Kreditur/.test(x))||"";
    const counts={bankUmum:null,bpr:null,lembagaPembiayaan:null,lainnya:null};
    const match=(label)=>{const m=lenderLine.match(new RegExp(label+"\\s+(\\d+)","i"));return m?Number(m[1]):null;};
    counts.bankUmum=match("Bank Umum");counts.bpr=match("BPR\\s*\\/\\s*BPRS");
    counts.lembagaPembiayaan=match("Lembaga Pembiayaan");counts.lainnya=match("Lainnya");
    const worst=(lines.find(x=>/Plafon Efektif/.test(x))||"").match(/([1-5])\s*\/\s*([A-Za-z]+\s+\d{4})/);
    return {plafonEfektif:p?.[0]??null,bakiDebet:b?.[0]??null,totalPlafon:p?.[4]??p?.[0]??null,totalBaki:b?.[4]??b?.[0]??null,kualitasTerburuk:worst?Number(worst[1]):null,bulanKualitasTerburuk:worst?.[2]||"",jumlahKreditur:counts};
  }
  function parseIdentity(pages){
    const first=(pages[0]||"")+"\n"+(pages[1]||"");
    const lines=first.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const nameGenderLine=lines.find(x=>/\b(?:PEREMPUAN|LAKI-LAKI)\b/i.test(x)&&!/Nama Sesuai Identitas/i.test(x));
    let name="",gender="";
    if(nameGenderLine){
      const m=nameGenderLine.match(/^\s*(?:Nama\s+Jenis Kelamin\s*)?([A-Z][A-Z .,'-]{3,}?)\s+(PEREMPUAN|LAKI-LAKI)\b/i);
      if(m){name=cleanFieldValue(m[1]);gender=m[2].toUpperCase();}
    }
    if(!name){
      const m=first.match(/Nama\s+Jenis Kelamin[\s\S]{0,180}?\n\s*([A-Z][A-Z .,'-]{3,}?)\s+(PEREMPUAN|LAKI-LAKI)\b/i);
      if(m){name=cleanFieldValue(m[1]);gender=m[2].toUpperCase();}
    }
    const nik=(first.match(/\b\d{16}\b/)||[])[0]||"";
    const birthMatch=first.match(/(\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+\d{4})\s+Tanggal Permintaan/i);
    const reqMatch=first.match(/Tanggal Permintaan[\s\S]{0,100}?(\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+\d{4}(?:\s+\d{2}:\d{2}:\d{2})?)/i);
    const posMatches=[...first.matchAll(/Posisi Data Terakhir[\s\S]{0,220}?((?:\d{1,2}\s+\w+\s+\d{4})|(?:[A-Za-z]+\s+\d{4}))/gi)].map(m=>m[1]);
    const posMatch=posMatches[0]||"";
    const periodeData=posMatches.at(-1)||"";
    const reportMatch=first.match(/Nomor Laporan\s*([A-Z0-9|/.-]{8,})/i);
    const refMatch=first.match(/Kode Ref\.?\s*Pengguna\s*([A-Z0-9/.-]+)/i);
    const birthPlaceMatch=first.match(/Tempat Lahir[\s\S]{0,80}?\n\s*([A-Za-z]{3,})\s+\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)/i);
    return {name,gender,nik,tempatLahir:birthPlaceMatch?.[1]||"",tanggalLahir:birthMatch?.[1]||"",tanggalPermintaan:reqMatch?.[1]||"",posisiDataTerakhir:posMatch,periodeData,nomorLaporan:reportMatch?.[1]||"",kodeReferensi:refMatch?.[1]||"",rawDataPokok:first.slice(Math.max(0,first.indexOf("Data Pokok Debitur")))};
  }
  function analyzeText(text){
    const normalized=String(text||"").replace(/\u00a0/g," ");
    const pages=normalized.split(/(?=\[HALAMAN\s+\d+\])/).filter(x=>/^\[HALAMAN\s+\d+\]/.test(x));
    const pageTexts=pages.map(x=>x.replace(/^\[HALAMAN\s+\d+\]\s*/,""));
    const identity=parseIdentity(pageTexts);
    const summaryPage=pageTexts.find(x=>/Ringkasan Fasilitas/.test(x))||"";
    const summary=parseSummary(summaryPage);
    const facilities=[];
    pageTexts.forEach((block,i)=>{
      if(i>=2 && /Pelapor/.test(block)){
        const f=parseFacilityPage(block,i+1);
        if(f) facilities.push(f);
      }
    });
    const noData=/data\s+tidak\s+ditemukan/i.test(normalized);
    let documentStatus="PERLU_VERIFIKASI";
    if(noData) documentStatus="DATA_TIDAK_DITEMUKAN";
    else if(facilities.length) documentStatus="DATA_FASILITAS_TERBACA";
    return {...identity,documentStatus,summary,summaryPlafon:summary.totalPlafon,summaryBaki:summary.totalBaki,facilities,facilityPages:facilities.length,rawDataPokok:identity.rawDataPokok};
  }
  async function processFiles(files){
    const selected=[...files].filter(f=>f.type==="application/pdf"||f.name.toLowerCase().endsWith(".pdf"));
    if(!selected.length){toast("Pilih file PDF terlebih dahulu.");return;}
    $("#progressWrap").hidden=false;
    for(let index=0;index<selected.length;index++){
      const file=selected[index];
      if(file.size>30*1024*1024){toast(`${file.name}: ukuran melebihi 30 MB.`);continue;}
      try{
        $("#progressText").textContent=`Membaca ${file.name}`;
        $("#progressPct").textContent="0%";$("#progressBar").style.width="0%";
        const extracted=await extractPdf(file,p=>{$("#progressPct").textContent=Math.round(p*100)+"%";$("#progressBar").style.width=(p*100)+"%";});
        const result=analyzeText(extracted.text);
        const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+index),fileName:file.name,size:file.size,processedAt:new Date().toISOString(),pages:extracted.pages,rawText:extracted.text.slice(0,1500000),parserVersion:"1.1.0",...result,warning:extracted.text.trim().length<80?"Teks PDF sangat sedikit; kemungkinan PDF scan atau terkunci. OCR diperlukan.":""};
        docs=docs.filter(d=>d.fileName!==file.name);docs.unshift(doc); saveDocs();
        toast(`${file.name} selesai dibaca. Verifikasi hasil ekstraksi.`);
      }catch(e){
        console.error(e);
        const box=$("#uploadResults");
        const msg=document.createElement("div");
        msg.className="parse-error";
        msg.innerHTML=`<strong>Gagal membaca: ${escapeHtml(file.name)}</strong><br>${escapeHtml(e.message||String(e))}`;
        box.prepend(msg);
        toast("PDF gagal dibaca. Lihat keterangan pada bagian hasil pembacaan.");
      }
    }
    $("#progressWrap").hidden=true;$("#pdfInput").value="";renderAll();
  }
  $("#pdfInput").addEventListener("change",e=>processFiles(e.target.files));
  const dz=$("#dropZone");
  ["dragenter","dragover"].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add("dragover")}));
  ["dragleave","drop"].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove("dragover")}));
  dz.addEventListener("drop",e=>processFiles(e.dataTransfer.files));

  function allFacilities(){return docs.flatMap(d=>d.facilities.map(f=>({...f,docName:d.fileName||"Dokumen SLIK",docId:d.id,debitur:d.name||"Tidak terbaca"})));}
  function renderDashboard(){
    const f=allFacilities(),plafon=f.reduce((a,x)=>a+(x.plafon||0),0),baki=f.reduce((a,x)=>a+(x.baki||0),0),bad=f.filter(x=>x.kol>=2).length;
    $("#statFacilities").textContent=num(f.length);$("#statPlafon").textContent=money(plafon);$("#statBaki").textContent=money(baki);$("#statBad").textContent=num(bad);
    const counts=[1,2,3,4,5].map(k=>f.filter(x=>x.kol===k).length),max=Math.max(1,...counts);
    $("#kolSummary").innerHTML=counts.some(Boolean)?counts.map((n,i)=>`<div class="kol-row"><span>Kol ${i+1}</span><div class="kol-track"><i style="width:${n/max*100}%"></i></div><strong>${n}</strong></div>`).join(""):'<div class="empty-state compact">Belum ada fasilitas teridentifikasi.</div>';
    $("#recentDocs").innerHTML=docs.length?docs.slice(0,5).map(d=>`<div class="recent-item"><div><strong>${escapeHtml(d.fileName||d.name)}</strong><small>${new Date(d.processedAt).toLocaleString("id-ID")} • ${d.pages} halaman</small></div><span>${d.documentStatus==="DATA_TIDAK_DITEMUKAN"?"Data tidak ditemukan":d.facilities.length+" fasilitas"}</span></div>`).join(""):'<div class="empty-state compact">Belum ada dokumen.</div>';
  }
  function renderFacilities(){
    const q=$("#facilitySearch").value.toLowerCase(),k=$("#kolFilter").value;
    const f=allFacilities().filter(x=>(!k||String(x.kol)===k)&&[x.bank,x.jenis,x.docName].join(" ").toLowerCase().includes(q));
    const noDataDocs=docs.filter(d=>d.documentStatus==="DATA_TIDAK_DITEMUKAN").length;
    $("#facilityBody").innerHTML=f.length?f.map(x=>`<tr><td><strong>${escapeHtml(x.bank)}</strong><br><small>${escapeHtml(x.docName)}</small></td><td>${escapeHtml(x.jenis)}</td><td>${money(x.plafon)}</td><td>${money(x.baki)}</td><td><span class="kol-badge ${x.kol>=3?'bad':x.kol===2?'mid':''}">Kol ${x.kol??"?"}</span></td><td>${x.hari??"—"}</td><td>${escapeHtml(x.status)}</td></tr>`).join(""):(noDataDocs?'<tr><td colspan="7" class="empty-cell">PDF berhasil dibaca. Dokumen menyatakan DATA TIDAK DITEMUKAN; tidak ada fasilitas kredit yang dapat ditampilkan.</td></tr>':'<tr><td colspan="7" class="empty-cell">Belum ada fasilitas yang berhasil diidentifikasi. Periksa status dokumen dan cocokkan dengan PDF sumber.</td></tr>');
  }
  function renderCollection(){
    const f=allFacilities(),risk=f.filter(x=>x.collectionFlag||x.kol>=2||x.hari>0),incomplete=f.filter(x=>x.kol==null||x.plafon==null||x.baki==null);
    $("#colRiskCount").textContent=num(risk.length);$("#colArrears").textContent=money(f.reduce((a,x)=>a+(x.tunggakan||0),0));$("#colIncomplete").textContent=num(incomplete.length);
    const priority=x=>x.kol===5?0:x.kol===4?1:x.kol===3?2:x.kol===2?3:x.kondisi==="Dihapusbukukan"?0:4;
    risk.sort((a,b)=>priority(a)-priority(b)||(b.hari||0)-(a.hari||0));
    $("#collectionList").innerHTML=risk.length?risk.map(x=>`<div class="recent-item"><div><strong>${escapeHtml(x.bank)}</strong><small>Hal. ${x.page} • Baki ${money(x.baki)} • Tunggakan ${money(x.tunggakan)} • ${x.hari??"—"} hari • ${escapeHtml(x.kondisi||"Status perlu verifikasi")}</small><small>Update ${escapeHtml(x.tanggalUpdate||"—")} • Jatuh tempo ${escapeHtml(x.tanggalJatuhTempo||"—")} • Akad ${escapeHtml(x.tanggalAkadAwal||"—")}</small></div><span class="kol-badge ${x.kol>=3?'bad':'mid'}">Kol ${x.kol??"?"}</span></div>`).join(""):'<div class="empty-state">Belum ada fasilitas berindikasi Kol 2–5 atau tunggakan. Tetap verifikasi seluruh dokumen.</div>';
  }
  function renderCompareSelects(){
    const opts=docs.map(d=>`<option value="${d.id}">${escapeHtml(d.fileName||d.name)} — ${escapeHtml(d.name||"Debitur")} (${new Date(d.processedAt).toLocaleDateString("id-ID")})</option>`).join("");
    $("#compareA").innerHTML=opts;$("#compareB").innerHTML=opts;
    if(docs.length>1)$("#compareB").selectedIndex=1;
  }
  function renderUpload(){
    $("#uploadResults").innerHTML=docs.length?docs.slice(0,8).map(d=>`<div class="recent-item"><div><strong>${escapeHtml(d.fileName||d.name)}</strong><small>${d.pages} halaman • ${new Date(d.processedAt).toLocaleString("id-ID")} • ${d.facilities.length} fasilitas terdeteksi</small><small><strong>Status: ${d.documentStatus==="DATA_TIDAK_DITEMUKAN"?"DATA TIDAK DITEMUKAN":d.documentStatus==="DATA_FASILITAS_TERBACA"?"DATA FASILITAS TERBACA":"PERLU VERIFIKASI"}</strong></small>${d.warning?`<small class="warning-text">${escapeHtml(d.warning)}</small>`:""}<small>Debitur terdeteksi: ${escapeHtml(d.name||"Belum terbaca")} • Identitas: ${d.nik?"Terbaca":"Tidak terbaca"} • Tanggal permintaan: ${escapeHtml(d.requestDate||"Tidak terbaca")}</small></div><button class="btn btn-outline btn-sm" data-delete="${d.id}">Hapus</button></div>`).join(""):'<div class="empty-state">Belum ada dokumen yang diproses.</div>';
    $$("[data-delete]").forEach(b=>b.addEventListener("click",()=>{docs=docs.filter(d=>d.id!==b.dataset.delete);saveDocs();}));
  }
  function renderReportPreview(){
    const el=$("#reportPreview"); if(!el)return;
    const d=docs[0];
    if(!d){el.innerHTML='<div class="empty-state">Unggah PDF SLIK untuk melihat pratinjau laporan lengkap.</div>';return;}
    const f=d.facilities||[], kol=[1,2,3,4,5].map(k=>f.filter(x=>x.kol===k).length);
    const risk=f.filter(x=>x.collectionFlag||x.kol>=2||x.hari>0);
    const totalBaki=f.reduce((a,x)=>a+(x.baki||0),0), totalTunggakan=f.reduce((a,x)=>a+(x.tunggakan||0),0);
    const moneyFmt=n=>money(n);
    el.innerHTML=`
      <div class="panel-head"><div><div class="eyebrow gold">EXECUTIVE REPORT PREVIEW</div><h3>Laporan SLIK — ${escapeHtml(d.name||"Debitur tidak terbaca")}</h3><p>${escapeHtml(d.name||"")} • ${escapeHtml(d.tanggalPermintaan||"Tanggal permintaan tidak terbaca")} • ${d.pages} halaman sumber</p></div><span class="kol-badge ${risk.length?'bad':''}">${f.length} fasilitas</span></div>
      <div class="stats-grid four">
        <article class="stat-card"><span>PLAFON EFEKTIF SLIK</span><strong>${moneyFmt(d.summary?.totalPlafon??f.reduce((a,x)=>a+(x.plafon||0),0))}</strong><small>Ringkasan sumber</small></article>
        <article class="stat-card"><span>BAKI DEBET SLIK</span><strong>${moneyFmt(d.summary?.totalBaki??totalBaki)}</strong><small>Ringkasan sumber</small></article>
        <article class="stat-card"><span>FASILITAS PERLU REVIEW</span><strong>${risk.length}</strong><small>Kol 2–5 / tunggakan / hapus buku</small></article>
        <article class="stat-card"><span>TOTAL TUNGGAKAN TERBACA</span><strong>${moneyFmt(totalTunggakan)}</strong><small>Pokok + bunga + denda</small></article>
      </div>
      <div class="report-preview-grid">
        <div><h4>Distribusi kolektibilitas</h4>${kol.map((n,i)=>`<div class="kol-row"><span>Kol ${i+1}</span><div class="kol-track"><i style="width:${f.length?n/Math.max(1,...kol)*100:0}%"></i></div><strong>${n}</strong></div>`).join("")}</div>
        <div><h4>Perhatian Collection</h4>${risk.length?risk.slice(0,8).map(x=>`<div class="recent-item"><div><strong>${escapeHtml(x.bank)}</strong><small>Hal. ${x.page} • ${escapeHtml(x.kondisi||"Status belum terbaca")} • ${x.hari??"—"} hari</small></div><span class="kol-badge ${x.kol>=3?'bad':'mid'}">Kol ${x.kol??"?"}</span></div>`).join(""):'<p class="muted">Tidak ada indikator Kol 2–5 yang terdeteksi. Tetap periksa seluruh fasilitas.</p>'}</div>
      </div>
      <p class="report-note">Isi laporan lengkap: identitas dan data pokok, ringkasan fasilitas, ${f.length} rincian fasilitas per halaman sumber, atribut akad dan kondisi, riwayat kualitas bulanan, serta daftar pemeriksaan Collection. Semua nilai tetap perlu direkonsiliasi dengan PDF asli.</p>`;
  }
  function renderAll(){renderDashboard();renderFacilities();renderCollection();renderCompareSelects();renderUpload();renderReportPreview();}
  $("#facilitySearch").addEventListener("input",renderFacilities);$("#kolFilter").addEventListener("change",renderFacilities);
  $("#clearDataBtn").addEventListener("click",()=>{if(confirm("Hapus seluruh dokumen dan data SLIK yang tersimpan di browser ini?")){docs=[];localStorage.removeItem("slik-reader-pro-v2");saveDocs();toast("Data lokal dihapus.");}});
  $("#compareBtn").addEventListener("click",()=>{
    const a=docs.find(d=>d.id===$("#compareA").value),b=docs.find(d=>d.id===$("#compareB").value);
    if(!a||!b||a.id===b.id){toast("Pilih dua dokumen yang berbeda.");return;}
    if(a.nik&&b.nik&&a.nik!==b.nik){$("#compareResult").innerHTML='<strong>Perbandingan dibatalkan.</strong><br>Identitas NIK pada kedua dokumen berbeda.';return;}
    const total=d=>d.facilities.reduce((s,x)=>s+(x.baki||0),0);
    $("#compareResult").innerHTML=`<h3>Hasil perbandingan</h3><p>${escapeHtml(a.fileName||a.name)} → ${escapeHtml(b.fileName||b.name)}</p><div class="stats-grid three"><article class="stat-card"><span>FASILITAS DOKUMEN A</span><strong>${a.facilities.length}</strong></article><article class="stat-card"><span>FASILITAS DOKUMEN B</span><strong>${b.facilities.length}</strong></article><article class="stat-card"><span>SELISIH BAKI DEBET TERDETEKSI</span><strong>${money(total(b)-total(a))}</strong></article></div><small>Selisih dihitung dari fasilitas yang berhasil dikenali oleh parser. Cocokkan fasilitas satu per satu sebelum menarik kesimpulan.</small>`;
  });
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  function csvEscape(v){return '"'+String(v??"").replace(/"/g,'""')+'"';}
  $("#downloadCsvBtn").addEventListener("click",()=>{
    const rows=[["Pelapor/Bank","Jenis","Plafon","Baki Debet","Kolektibilitas","Hari Tunggakan","Dokumen"],...allFacilities().map(x=>[x.bank,x.jenis,x.plafon,x.baki,x.kol,x.hari,x.docName])];
    download(new Blob(["\ufeff"+rows.map(r=>r.map(csvEscape).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}),"Rekap_Fasilitas_SLIK.csv");
  });
  async function exportExcel(){
    if(!docs.length){toast("Belum ada data untuk diekspor.");return;}
    if(!window.ExcelJS){toast("Library Excel belum tersedia. Hubungkan internet saat pertama kali membuka.");return;}
    const d=docs[0],f=d.facilities||[],wb=new ExcelJS.Workbook();wb.creator="SLIK Reader & Analysis Pro";wb.subject="Laporan lengkap SLIK dan analisis Collection";
    const navy="14263B",gold="C7A45B",white="FFFFFF",red="D94B50";
    function styleSheet(ws){ws.views=[{state:"frozen",ySplit:1}];ws.getRow(1).font={bold:true,color:{argb:"FF"+white}};ws.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF"+navy}};ws.getRow(1).alignment={vertical:"middle",wrapText:true};ws.getRow(1).height=28;ws.autoFilter={from:{row:1,column:1},to:{row:1,column:ws.columnCount}};ws.eachRow((r,i)=>{if(i>1)r.alignment={vertical:"top",wrapText:true};});}
    const ws=wb.addWorksheet("Ringkasan Eksekutif");
    ws.addRows([["SLIK READER & ANALYSIS PRO — LAPORAN LENGKAP"],["Nama Debitur",d.name||"Tidak terbaca"],["Jenis Kelamin",d.gender||"—"],["Nomor Identitas",d.nik||"—"],["Tempat / Tanggal Lahir",[d.tempatLahir,d.tanggalLahir].filter(Boolean).join(" / ")||"—"],["Tanggal Permintaan",d.tanggalPermintaan||"—"],["Posisi Data Terakhir",d.posisiDataTerakhir||"—"],["Periode Data Pelapor",d.periodeData||"—"],["Nomor Laporan",d.nomorLaporan||"—"],["Kode Referensi",d.kodeReferensi||"—"],["Dokumen Sumber",d.fileName||"Dokumen SLIK"],["Jumlah Halaman PDF",d.pages],["Jumlah Fasilitas Terbaca",f.length],["Plafon Efektif SLIK",d.summary?.totalPlafon??null],["Baki Debet SLIK",d.summary?.totalBaki??null],["Kualitas Terburuk",d.summary?.kualitasTerburuk??null],["Bulan Kualitas Terburuk",d.summary?.bulanKualitasTerburuk||"—"],["Jumlah Kreditur Bank Umum",d.summary?.jumlahKreditur?.bankUmum??null],["Jumlah Kreditur BPR/BPRS",d.summary?.jumlahKreditur?.bpr??null],["Jumlah Kreditur Lembaga Pembiayaan",d.summary?.jumlahKreditur?.lembagaPembiayaan??null],["Jumlah Kreditur Lainnya",d.summary?.jumlahKreditur?.lainnya??null],["Total Baki Debet Fasilitas Terbaca",f.reduce((a,x)=>a+(x.baki||0),0)],["Total Tunggakan Pokok",f.reduce((a,x)=>a+(x.tunggakanPokok||0),0)],["Total Tunggakan Bunga",f.reduce((a,x)=>a+(x.tunggakanBunga||0),0)],["Total Denda",f.reduce((a,x)=>a+(x.denda||0),0)],["Total Tunggakan + Denda",f.reduce((a,x)=>a+(x.tunggakan||0),0)],["Fasilitas Kol 1",f.filter(x=>x.kol===1).length],["Fasilitas Kol 2",f.filter(x=>x.kol===2).length],["Fasilitas Kol 3",f.filter(x=>x.kol===3).length],["Fasilitas Kol 4",f.filter(x=>x.kol===4).length],["Fasilitas Kol 5",f.filter(x=>x.kol===5).length],["Catatan","Nilai ringkasan SLIK dan hasil penjumlahan fasilitas dapat berbeda karena cakupan/struktur data. Rekonsiliasi dengan PDF sumber wajib dilakukan."],["Status Dokumen",d.documentStatus||"Perlu verifikasi"]]);
    ws.columns=[{width:38},{width:60}];styleSheet(ws);ws.getRow(1).font={bold:true,size:15,color:{argb:"FF"+gold}};[13,14,21,22,23,24,25].forEach(r=>{ws.getCell(r,2).numFmt='"Rp" #,##0;[Red]-"Rp" #,##0';});
    const id=wb.addWorksheet("Identitas & Data Pokok");id.addRows([["Elemen","Nilai"],["Nama",d.name],["Jenis Kelamin",d.gender],["Nomor Identitas",d.nik],["Tempat Lahir",d.tempatLahir],["Tanggal Lahir",d.tanggalLahir],["Tanggal Permintaan",d.tanggalPermintaan],["Posisi Data Terakhir",d.posisiDataTerakhir],["Periode Data Pelapor",d.periodeData],["Nomor Laporan",d.nomorLaporan],["Kode Referensi",d.kodeReferensi],[],["DATA POKOK DEBITUR — TEKS SUMBER"]]);
    String(d.rawDataPokok||"").split(/\r?\n/).filter(Boolean).forEach(line=>id.addRow([line]));id.columns=[{width:55},{width:110}];styleSheet(id);
    const fieldMap=[["Halaman Sumber","page"],["Pelapor / Bank","bank"],["Cabang","cabang"],["Tanggal Update","tanggalUpdate"],["Nomor Rekening","noRekening"],["Kualitas","kualitasText"],["Kol","kol"],["Jumlah Hari Tunggakan","hari"],["Baki Debet","baki"],["Sifat Kredit/Pembiayaan","sifat"],["Jenis Kredit/Pembiayaan","jenis"],["Akad Kredit/Pembiayaan","akad"],["Frekuensi Perpanjangan","frekuensiPerpanjangan"],["Nomor Akad Awal","noAkadAwal"],["Tanggal Akad Awal","tanggalAkadAwal"],["Nomor Akad Akhir","noAkadAkhir"],["Tanggal Akad Akhir","tanggalAkadAkhir"],["Tanggal Awal Kredit","tanggalAwalKredit"],["Tanggal Mulai","tanggalMulai"],["Tanggal Jatuh Tempo","tanggalJatuhTempo"],["Kategori Debitur","kategoriDebitur"],["Jenis Penggunaan","penggunaan"],["Sektor Ekonomi","sektorEkonomi"],["Kredit Program Pemerintah","kreditProgram"],["Lokasi Proyek","lokasiProyek"],["Valuta","valuta"],["Suku Bunga/Imbalan","sukuBunga"],["Plafon Awal","plafonAwal"],["Plafon","plafon"],["Realisasi/Pencairan Bulan Berjalan","realisasi"],["Tunggakan Pokok","tunggakanPokok"],["Tunggakan Bunga","tunggakanBunga"],["Frekuensi Tunggakan","frekuensiTunggakan"],["Denda","denda"],["Sebab Macet","sebabMacet"],["Tanggal Macet","tanggalMacet"],["Frekuensi Restrukturisasi","frekuensiRestrukturisasi"],["Tanggal Restrukturisasi Akhir","tanggalRestrukturisasiAkhir"],["Cara Restrukturisasi","caraRestrukturisasi"],["Kondisi","kondisi"],["Tanggal Kondisi","tanggalKondisi"],["Jenis Suku Bunga/Imbalan","jenisSukuBunga"],["Keterangan","keterangan"]];
    const fac=wb.addWorksheet("Seluruh Fasilitas");fac.addRow(fieldMap.map(x=>x[0]));f.forEach(x=>fac.addRow(fieldMap.map(y=>x[y[1]]??"")));fac.columns=fieldMap.map((x,i)=>({width:i===1?42:i===2?30:22}));styleSheet(fac);["baki","plafonAwal","plafon","realisasi","tunggakanPokok","tunggakanBunga","denda"].forEach(k=>{const ci=fieldMap.findIndex(x=>x[1]===k)+1;if(ci>0)fac.getColumn(ci).numFmt='"Rp" #,##0;[Red]-"Rp" #,##0';});
    const hist=wb.addWorksheet("Riwayat Kolektibilitas");hist.addRow(["Halaman","Pelapor/Bank","Bulan","Kolektibilitas","Hari Tunggakan"]);f.forEach(x=>(x.riwayatBulanan||[]).forEach(h=>hist.addRow([x.page,x.bank,h.bulan,h.kol??"",h.hari??""])));hist.columns=[{width:12},{width:42},{width:16},{width:18},{width:18}];styleSheet(hist);
    const col=wb.addWorksheet("Analisis Collection");col.addRow(["Halaman","Pelapor/Bank","Kolektibilitas","Hari Tunggakan","Baki Debet","Tunggakan Pokok","Tunggakan Bunga","Denda","Total Tunggakan + Denda","Kondisi","Tanggal Update","Tanggal Macet","Tanggal Kondisi","Tanggal Jatuh Tempo","Rekomendasi Pemeriksaan"]);
    f.filter(x=>x.collectionFlag||x.kol>=2||x.hari>0).forEach(x=>col.addRow([x.page,x.bank,x.kol,x.hari,x.baki,x.tunggakanPokok,x.tunggakanBunga,x.denda,x.tunggakan,x.kondisi,x.tanggalUpdate,x.tanggalMacet,x.tanggalKondisi,x.tanggalJatuhTempo,x.kol===5?"Prioritaskan verifikasi status penyelesaian/pelunasan dan bukti hapus buku":x.hari>0?"Konfirmasi posisi tunggakan terbaru":"Telaah riwayat kualitas"]));col.columns=[{width:12},{width:42},{width:16},{width:16},{width:20},{width:20},{width:20},{width:18},{width:24},{width:30},{width:20},{width:20},{width:20},{width:20},{width:55}];styleSheet(col);
    const lenderMap=new Map();f.forEach(x=>{const k=x.bank||"Tidak teridentifikasi";if(!lenderMap.has(k))lenderMap.set(k,{bank:k,jumlah:0,plafon:0,baki:0,kol1:0,kol2:0,kol3:0,kol4:0,kol5:0});const g=lenderMap.get(k);g.jumlah++;g.plafon+=x.plafon||0;g.baki+=x.baki||0;if(x.kol)g["kol"+x.kol]++;});
    const lenders=wb.addWorksheet("Rekap per Pelapor");lenders.addRow(["Pelapor/Bank","Jumlah Fasilitas","Total Plafon","Total Baki Debet","Kol 1","Kol 2","Kol 3","Kol 4","Kol 5"]);[...lenderMap.values()].sort((a,b)=>b.baki-a.baki).forEach(g=>lenders.addRow([g.bank,g.jumlah,g.plafon,g.baki,g.kol1,g.kol2,g.kol3,g.kol4,g.kol5]));lenders.columns=[{width:48},{width:18},{width:22},{width:22},{width:12},{width:12},{width:12},{width:12},{width:12}];styleSheet(lenders);[3,4].forEach(c=>lenders.getColumn(c).numFmt='"Rp" #,##0;[Red]-"Rp" #,##0');
    const audit=wb.addWorksheet("Audit Sumber");audit.addRow(["Halaman PDF","Pelapor","Tanggal Update","Kualitas","Cuplikan teks sumber"]);f.forEach(x=>audit.addRow([x.page,x.bank,x.tanggalUpdate,x.kualitasText,x.sourceText]));audit.columns=[{width:14},{width:42},{width:20},{width:18},{width:110}];styleSheet(audit);
    const buf=await wb.xlsx.writeBuffer();download(new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"SLIK_Analysis_Report_Lengkap.xlsx");toast("Excel laporan lengkap berhasil dibuat.");
  }
  function exportPdf(){
    if(!docs.length){toast("Belum ada data untuk diekspor.");return;}
    if(!window.jspdf?.jsPDF){toast("Library PDF belum tersedia. Hubungkan internet saat pertama kali membuka.");return;}
    const d=docs[0],f=d.facilities||[],{jsPDF}=window.jspdf,pdf=new jsPDF({orientation:"portrait",unit:"mm",format:"a4"}),W=210,H=297,navy=[20,38,59],gold=[199,164,91],ink=[38,49,62],muted=[105,115,126],red=[190,55,60];
    const fmt=v=>v===null||v===undefined||v===""?"—":typeof v==="number"&&/plafon|baki|tunggakan|denda|realisasi/i.test(String(v))?money(v):String(v);
    function header(title,sub){pdf.setFillColor(...navy);pdf.rect(0,0,W,27,"F");pdf.setTextColor(...gold);pdf.setFont("helvetica","bold");pdf.setFontSize(14);pdf.text("SLIK READER & ANALYSIS PRO",13,11);pdf.setTextColor(255,255,255);pdf.setFontSize(9);pdf.text(title,13,18);pdf.setFont("helvetica","normal");pdf.setFontSize(7);pdf.text(sub||"Laporan rahasia — penggunaan terbatas sesuai kewenangan",13,23);}
    function footer(){pdf.setDrawColor(...gold);pdf.line(13,284,197,284);pdf.setFontSize(7);pdf.setTextColor(...muted);pdf.text("RAHASIA • Hasil ekstraksi wajib diverifikasi terhadap dokumen SLIK sumber",13,289);pdf.text("Halaman "+pdf.internal.getNumberOfPages(),197,289,{align:"right"});}
    function sectionTitle(t,y){pdf.setFont("helvetica","bold");pdf.setFontSize(10);pdf.setTextColor(...navy);pdf.text(t,13,y);pdf.setDrawColor(...gold);pdf.line(13,y+2,197,y+2);return y+8;}
    function kv(label,value,x,y,w=88){pdf.setFont("helvetica","bold");pdf.setFontSize(7);pdf.setTextColor(...muted);pdf.text(label,x,y);pdf.setFont("helvetica","normal");pdf.setFontSize(8);pdf.setTextColor(...ink);const lines=pdf.splitTextToSize(String(value??"—"),w);pdf.text(lines,x,y+4);return y+4+lines.length*3.7;}
    function newPage(title,sub){pdf.addPage();header(title,sub);}
    // Cover and executive summary
    header("LAPORAN ANALISIS SLIK & COLLECTION",d.name||"Debitur tidak terbaca");
    pdf.setTextColor(...ink);pdf.setFont("helvetica","bold");pdf.setFontSize(20);pdf.text("LAPORAN LENGKAP",13,48);
    pdf.setFont("helvetica","normal");pdf.setFontSize(10);pdf.text("Informasi Debitur • Ringkasan Fasilitas • Analisis Collection",13,56);
    let y=72;
    y=sectionTitle("A. IDENTITAS DAN INFORMASI LAPORAN",y);
    const identityRows=[["Nama Debitur",d.name],["Jenis Kelamin",d.gender],["Nomor Identitas",d.nik],["Tempat Lahir",d.tempatLahir],["Tanggal Lahir",d.tanggalLahir],["Tanggal Permintaan",d.tanggalPermintaan],["Posisi Data Terakhir",d.posisiDataTerakhir],["Periode Data Pelapor",d.periodeData],["Nomor Laporan",d.nomorLaporan],["Kode Referensi",d.kodeReferensi],["Nama File Sumber",d.fileName||"Dokumen SLIK"]];
    identityRows.forEach((r,i)=>{const col=i%2,row=Math.floor(i/2),yy=y+row*13;kv(r[0],r[1]||"—",13+col*94,yy,88);});y+=Math.ceil(identityRows.length/2)*13+5;
    y=sectionTitle("B. RINGKASAN FASILITAS SLIK",y);
    const sm=d.summary||{};
    const summaryRows=[["Plafon Efektif",sm.totalPlafon],["Baki Debet",sm.totalBaki],["Kualitas Terburuk",sm.kualitasTerburuk?`Kol ${sm.kualitasTerburuk} • ${sm.bulanKualitasTerburuk}`:"—"],["Jumlah Fasilitas Terbaca",f.length],["Kreditur Bank Umum",sm.jumlahKreditur?.bankUmum],["Kreditur BPR/BPRS",sm.jumlahKreditur?.bpr],["Kreditur Lembaga Pembiayaan",sm.jumlahKreditur?.lembagaPembiayaan],["Kreditur Lainnya",sm.jumlahKreditur?.lainnya],["Total Tunggakan Pokok",f.reduce((a,x)=>a+(x.tunggakanPokok||0),0)],["Total Tunggakan Bunga",f.reduce((a,x)=>a+(x.tunggakanBunga||0),0)],["Total Denda",f.reduce((a,x)=>a+(x.denda||0),0)]];
    summaryRows.forEach((r,i)=>{const col=i%2,row=Math.floor(i/2),val=[0,1,8,9,10].includes(i)?money(r[1]):r[1]??"—";kv(r[0],val,13+col*94,y+row*13,88);});y+=Math.ceil(summaryRows.length/2)*13+5;
    y=sectionTitle("C. DISTRIBUSI KOLEKTIBILITAS",y);
    [1,2,3,4,5].forEach((k,i)=>{const n=f.filter(x=>x.kol===k).length;pdf.setFillColor(k===5?red[0]:gold[0],k===5?red[1]:gold[1],k===5?red[2]:gold[2]);pdf.roundedRect(13+i*37, y, 32, 17,2,2,"F");pdf.setTextColor(255,255,255);pdf.setFontSize(8);pdf.text("KOL "+k,29+i*37,y+6,{align:"center"});pdf.setFontSize(12);pdf.text(String(n),29+i*37,y+13,{align:"center"});});
    y+=27;
    y=sectionTitle("D. REKAP FASILITAS PER PELAPOR",y);
    const lenderGroups=new Map();f.forEach(x=>{const key=x.bank||"Tidak teridentifikasi";if(!lenderGroups.has(key))lenderGroups.set(key,{count:0,baki:0,plafon:0});const g=lenderGroups.get(key);g.count++;g.baki+=x.baki||0;g.plafon+=x.plafon||0;});
    [...lenderGroups.entries()].sort((a,b)=>b[1].baki-a[1].baki).forEach(([bank,g])=>{const line=`${bank} | ${g.count} fasilitas | Plafon ${money(g.plafon)} | Baki ${money(g.baki)}`;const lines=pdf.splitTextToSize(line,180);pdf.setFontSize(7);pdf.setTextColor(...ink);pdf.text(lines,14,y);y+=lines.length*3.5+1;});
    y+=4;
    if(y>245){footer();newPage("ANALISIS COLLECTION — LANJUTAN","Daftar pemeriksaan fasilitas");y=39;}
    y=sectionTitle("E. CATATAN ANALISIS COLLECTION",y);
    const risk=f.filter(x=>x.collectionFlag||x.kol>=2||x.hari>0);
    const riskLines=risk.length?risk.slice(0,15).map((x,i)=>`${i+1}. ${x.bank} | Hal. ${x.page} | Kol ${x.kol??"?"} | ${x.hari??"—"} hari | Baki ${money(x.baki)} | ${x.kondisi||"Perlu verifikasi"}`):["Tidak ada indikator Kol 2–5 atau tunggakan yang berhasil terdeteksi."];
    riskLines.forEach(t=>{const lines=pdf.splitTextToSize(t,180);pdf.setFontSize(7);pdf.setTextColor(...ink);pdf.text(lines,14,y);y+=lines.length*3.5+1;});
    y+=4;pdf.setFontSize(7);pdf.setTextColor(...muted);pdf.text(pdf.splitTextToSize("PENTING: Kualitas dan tunggakan mengikuti tanggal update pelapor pada SLIK, bukan posisi real-time. Kondisi Lunas atau Dihapusbukukan pada sumber harus diverifikasi dengan bukti dan sistem internal. SLIK bukan satu-satunya dasar pengambilan keputusan.",180),13,Math.min(y,273));
    footer();
    // Data Pokok Debitur, preserved as source text
    const pokok=String(d.rawDataPokok||"").split(/\r?\n/).filter(Boolean);
    if(pokok.length){newPage("DATA POKOK DEBITUR","Ekstrak teks sumber halaman 1–2");y=39;pokok.forEach(line=>{const lines=pdf.splitTextToSize(line,182);if(y+lines.length*3.5>276){footer();newPage("DATA POKOK DEBITUR — LANJUTAN","Ekstrak teks sumber");y=39;}pdf.setFontSize(7);pdf.setTextColor(...ink);pdf.text(lines,13,y);y+=lines.length*3.5+1;});footer();}
    // Full detailed register: one readable page per facility
    f.forEach((x,i)=>{
      newPage(`RINCIAN FASILITAS ${i+1} DARI ${f.length}`,`${x.bank} • halaman sumber PDF ${x.page}`);
      pdf.setTextColor(...ink);pdf.setFont("helvetica","bold");pdf.setFontSize(12);pdf.text(pdf.splitTextToSize(x.bank,180),13,38);
      pdf.setFont("helvetica","normal");pdf.setFontSize(8);pdf.setTextColor(...muted);pdf.text(`Cabang: ${x.cabang||"—"}    Update: ${x.tanggalUpdate||"—"}    Sumber: halaman ${x.page}`,13,47);
      const cards=[["BAKI DEBET",money(x.baki)],["PLAFON",money(x.plafon)],["KOLEKTIBILITAS",`Kol ${x.kol??"—"} ${x.kualitasText||""}`],["HARI TUNGGAKAN",x.hari??"—"]];
      cards.forEach((c,j)=>{const xx=13+j*46;pdf.setFillColor(244,246,249);pdf.roundedRect(xx,53,42,19,2,2,"F");pdf.setFontSize(6);pdf.setTextColor(...muted);pdf.text(c[0],xx+2,59);pdf.setFontSize(8);pdf.setFont("helvetica","bold");pdf.setTextColor(...navy);pdf.text(String(c[1]),xx+2,67);pdf.setFont("helvetica","normal");});
      let yy=82;
      const left=[["Nomor Rekening",x.noRekening],["Sifat Kredit/Pembiayaan",x.sifat],["Jenis Kredit/Pembiayaan",x.jenis],["Akad Kredit/Pembiayaan",x.akad],["Nomor Akad Awal",x.noAkadAwal],["Tanggal Akad Awal",x.tanggalAkadAwal],["Nomor Akad Akhir",x.noAkadAkhir],["Tanggal Akad Akhir",x.tanggalAkadAkhir],["Tanggal Awal Kredit",x.tanggalAwalKredit],["Tanggal Mulai",x.tanggalMulai],["Tanggal Jatuh Tempo",x.tanggalJatuhTempo],["Kategori Debitur",x.kategoriDebitur],["Jenis Penggunaan",x.penggunaan],["Sektor Ekonomi",x.sektorEkonomi],["Lokasi Proyek",x.lokasiProyek],["Kredit Program Pemerintah",x.kreditProgram],["Valuta",x.valuta]];
      const right=[["Plafon Awal",money(x.plafonAwal)],["Realisasi Bulan Berjalan",money(x.realisasi)],["Tunggakan Pokok",money(x.tunggakanPokok)],["Tunggakan Bunga",money(x.tunggakanBunga)],["Denda",money(x.denda)],["Total Tunggakan + Denda",money(x.tunggakan)],["Frekuensi Tunggakan",x.frekuensiTunggakan],["Sebab Macet",x.sebabMacet],["Tanggal Macet",x.tanggalMacet],["Frekuensi Restrukturisasi",x.frekuensiRestrukturisasi],["Tanggal Restrukturisasi Akhir",x.tanggalRestrukturisasiAkhir],["Cara Restrukturisasi",x.caraRestrukturisasi],["Kondisi",x.kondisi],["Tanggal Kondisi",x.tanggalKondisi],["Suku Bunga/Imbalan",x.sukuBunga],["Jenis Suku Bunga",x.jenisSukuBunga],["Keterangan",x.keterangan]];
      const drawColumn=(arr,xx)=>{let cy=yy;arr.forEach(r=>{pdf.setFont("helvetica","bold");pdf.setFontSize(6.5);pdf.setTextColor(...muted);pdf.text(r[0],xx,cy);pdf.setFont("helvetica","normal");pdf.setFontSize(7.3);pdf.setTextColor(...ink);const lines=pdf.splitTextToSize(String(r[1]??"—"),86);pdf.text(lines,xx,cy+3.2);cy+=3.2+Math.max(1,lines.length)*3.1+1.1;});};
      drawColumn(left,13);drawColumn(right,108);
      const maxY=272;
      pdf.setDrawColor(...gold);pdf.line(13,maxY,197,maxY);pdf.setFont("helvetica","bold");pdf.setFontSize(7);pdf.setTextColor(...navy);pdf.text("RIWAYAT KOLEKTIBILITAS BULANAN",13,maxY+5);
      const hist=x.riwayatBulanan||[];const historyText=hist.map(h=>`${h.bulan}: ${h.kol?`Kol ${h.kol}`:"—"} / ${h.hari??"—"} hari`).join("   |   ");
      pdf.setFont("helvetica","normal");pdf.setFontSize(6);pdf.setTextColor(...ink);pdf.text(pdf.splitTextToSize(historyText||"Riwayat bulanan tidak terbaca dari sumber.",182),13,maxY+10);
      footer();
    });
    pdf.save("SLIK_Analysis_Report_Lengkap.pdf");toast("PDF laporan lengkap berhasil dibuat.");
  }
  $("#exportExcelBtn").addEventListener("click",exportExcel);$("#exportPdfBtn").addEventListener("click",exportPdf);
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("#installBtn").hidden=false;});
  $("#installBtn").addEventListener("click",async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;});
  if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./service-worker.js").catch(console.warn);
  renderAll();
})();