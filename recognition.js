"use strict";

const countries = [
  [/REPUBBL(?:ICA|IC[ A]+) ITALIANA|\bITALIA\b/, "Italia"],
  [/\bESPA[ÑN]A\b/, "Spagna"],
  [/R[ÉE]PUBLIQUE FRAN[ÇC]AISE|\bFRANCE\b/, "Francia"],
  [/\bPORTUGAL\b/, "Portogallo"],
  [/\bBUNDESREPUBLIK DEUTSCHLAND\b|\bDEUTSCHLAND\b/, "Germania"],
  [/\bBELGIQUE\b|\bBELGIE\b|\bBELGIEN\b/, "Belgio"],
  [/\bNEDERLAND\b/, "Paesi Bassi"],
  [/\bMALTA\b/, "Malta"],
  [/\bSAN MARINO\b/, "San Marino"],
  [/\bVATICANO\b/, "Città del Vaticano"],
  [/\bMONACO\b/, "Monaco"],
  [/\bUNITED STATES OF AMERICA\b/, "Stati Uniti"],
  [/\bCANADA\b/, "Canada"],
  [/\bAUSTRALIA\b/, "Australia"],
  [/\bSCHWEIZ\b|\bCONF[ŒO]DERATIO HELVETICA\b|\bHELVETIA\b/, "Svizzera"],
  [/\bMEXICO\b|\bMEXICANOS\b/, "Messico"],
  [/\bBRASIL\b/, "Brasile"],
];

function interpret(sideReads, year = new Date().getFullYear()) {
  const values = { paese: new Set(), anno: new Set(), valore: new Set() };
  for (const reads of sideReads) {
    // Each side may have been read with several orientations.
    for (const read of reads) {
      const phrase = read.toUpperCase().replace(/\s+/g, " ").trim();
      for (const [pattern, country] of countries) {
        if (pattern.test(phrase)) values.paese.add(country);
      }
      for (const match of phrase.matchAll(/\b(?:1[5-9]\d{2}|20\d{2})\b/g)) {
        if (+match[0] <= year) values.anno.add(match[0]);
      }
      for (const match of phrase.matchAll(/\b(50|20|10|5|2|1)\s*(EURO\s*CENT|CENT(?:ESIMI|IMES?)?|EURO)\b/g)) {
        const [, number, unit] = match;
        if (unit.includes("CENT")) values.valore.add(number + (+number === 1 ? " centesimo" : " centesimi"));
        else if (+number <= 2) values.valore.add(number + " euro");
      }
      for (const match of phrase.matchAll(/\b([1-9]\d{0,3})\s*(LIRE|LIRA)\b/g)) {
        values.valore.add(match[1] + (+match[1] === 1 ? " lira" : " lire"));
      }
      for (const match of phrase.matchAll(/\bL\.?\s*([1-9]\d{0,3})\b/g)) {
        if (+match[1] < 1500 && (/\bITALIANA\b/.test(phrase) || values.paese.has("Italia"))) {
          values.valore.add(match[1] + (+match[1] === 1 ? " lira" : " lire"));
        }
      }
      for (const match of phrase.matchAll(/\b(ONE|TWO|FIVE|TEN|TWENTY|FIFTY|[1-9]\d{0,3})\s+(DOLLARS?|PENCE|PENNY|PESOS?|REAIS|REAL|FRANCS?|PFENNIG|CENTS)\b/g)) {
        values.valore.add(match[0].toLowerCase());
      }
      if (/\bQUARTER DOLLAR\b/.test(phrase)) {
        values.paese.add("Stati Uniti");
        values.valore.add("¼ dollaro USA");
      }
      for (const match of phrase.matchAll(/\b([12])\s*€/g)) values.valore.add(match[1] + " euro");
    }
  }
  const candidate = Object.fromEntries(Object.entries(values).map(([field, entries]) =>
    [field, entries.size === 1 ? [...entries][0] : ""]));
  const missing = Object.entries(candidate).filter(([, value]) => !value).map(([field]) =>
    field === "valore" ? "valore nominale" : field);
  return {
    candidati: missing.length === 3 ? [] : [{
      ...candidate, motivo: "Dati letti dalle iscrizioni. Controllali sulla moneta.",
    }],
    dettaglio: missing.length ? missing.join(", ") + ". Inquadra da vicino le iscrizioni con luce uniforme." : "",
  };
}

function combineRecognition(sides, matches) {
  const result = interpret(sides);
  const found = result.candidati[0] || { paese: "", anno: "", valore: "" };
  const catalogValues = new Set(matches.map(match => match.value));
  const catalogCountries = new Set(matches.map(match => match.country).filter(Boolean));
  if (catalogValues.size === 1) {
    const [value] = catalogValues;
    if (!found.valore || found.valore === value) {
      found.valore = value;
      if (catalogCountries.size === 1) {
        const [country] = catalogCountries;
        if (!found.paese || found.paese === country) found.paese = country;
        else found.paese = "";
      }
      if (found.anno && +found.anno < 1999 && /euro|centesim/.test(value)) found.anno = "";
    } else {
      found.valore = "";
    }
  } else if (catalogValues.size > 1) {
    found.valore = "";
  }
  const missing = [!found.paese && "paese", !found.anno && "anno", !found.valore && "valore nominale"].filter(Boolean);
  return {
    candidati: missing.length === 3 ? [] : [{
      ...found, motivo: matches.length ?
        "Confronto fotografico e lettura delle iscrizioni. Controlla i dati sulla moneta." :
        "Dati letti dalle iscrizioni. Controllali sulla moneta.",
    }],
    dettaglio: missing.length ? missing.join(", ") + ". Inquadra da vicino le iscrizioni con luce uniforme." : "",
  };
}

async function readDate(worker, image, box, match) {
  const view = coinCanvas(image, box, 860, match.angle);
  const [x,y,width,height] = match.dateArea.map(value => Math.round(value * view.width));
  const crop = document.createElement("canvas");
  crop.width = width * 2 + 40;
  crop.height = height * 2 + 40;
  const ctx = crop.getContext("2d", { willReadFrequently: true });
  const dates = new Set();
  await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE, tessedit_char_whitelist: "0123456789" });
  try {
    for (const invert of [false,true]) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0,0,crop.width,crop.height);
      ctx.drawImage(view,x,y,width,height,20,20,width*2,height*2);
      const pixels = ctx.getImageData(20,20,width*2,height*2);
      const data = pixels.data;
      let min=255,max=0;
      for(let i=0;i<data.length;i+=4) {
        const gray=Math.round(data[i]*.299+data[i+1]*.587+data[i+2]*.114);
        data[i]=gray;
        min=Math.min(min,gray);max=Math.max(max,gray);
      }
      for(let i=0;i<data.length;i+=4){
        const gray=Math.round((data[i]-min)*255/Math.max(32,max-min));
        data[i]=data[i+1]=data[i+2]=invert?255-gray:gray;
      }
      ctx.putImageData(pixels,20,20);
      const {data:ocr}=await worker.recognize(crop);
      const year=ocr.text.trim();
      const euro=match.value==="1 euro";
      if(ocr.confidence>=60&&/^\d{4}$/.test(year)&&+year>=(euro?1999:1900)&&+year<=new Date().getFullYear()){
        dates.add(year);
      }
    }
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT, tessedit_char_whitelist: "" });
  }
  return dates.size===1?[...dates][0]:"";
}

async function recognizeCoins(photos, onProgress) {
  const asset = (path) => new URL(path, document.baseURI).href;
  let worker, timer, expired = false;
  const scan = async () => {
    worker = await Tesseract.createWorker("eng", 1, {
      workerPath: asset("./ocr/worker.min.js"),
      workerBlobURL: false,
      corePath: asset("./ocr/tesseract-core-lstm.wasm.js"),
      langPath: asset("./ocr"),
      errorHandler: () => {},
    });
    if (expired) return worker.terminate();
    await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT });
    const references = await fetch(asset("./euro-references.json"))
      .then((response) => response.ok ? response.json() : [])
      .catch(() => []);
    const sides = [], rankedSides = [], images = [];
    for (const [index, src] of photos.entries()) {
      onProgress(index === 0 ? "Rilevamento della moneta sul fronte…" : "Rilevamento della moneta sul retro…");
      const image = new Image();
      image.src = src;
      await image.decode();
      const detected = locateCoin(image);
      const full = { x: 0, y: 0, width: image.width, height: image.height };
      const almostSquare = Math.abs(image.width / image.height - 1) < .15;
      const boxes = detected ? [detected] : [];
      const fillsFrame = detected && Math.min(detected.width,detected.height) >= Math.min(image.width,image.height)*.79;
      if (almostSquare && (!detected || fillsFrame || Math.min(detected.width,detected.height) < image.width*.48)) {
        boxes.push(full, {x:full.width*.03,y:full.height*.03,width:full.width*.94,height:full.height*.94});
      }
      const ranks = new Map();
      for (const box of boxes) {
        for (const match of rankCoins(coinDescriptor(image,box),references)) {
          const key = match.value + "|" + (match.country || "");
          if (match.score > (ranks.get(key)?.score || 0)) ranks.set(key,{...match,box});
        }
      }
      images.push({ image, box: detected || full });
      rankedSides.push([...ranks.values()].sort((a,b)=>b.score-a.score));
    }
    const matches = rankedSides.map(ranks => reliableMatch(ranks));
    // A confirmed common side constrains denomination, which helps separate similar national faces.
    for (let i = 0; i < matches.length; i++) {
      const other = matches[1 - i];
      if (!matches[i] && other && !other.country) {
        matches[i] = reliableMatch(rankedSides[i].filter(match => match.country && match.value === other.value), .47);
      }
    }
    for (const [index, photo] of images.entries()) {
      onProgress(index === 0 ? "Lettura del fronte…" : "Lettura del retro…");
      const reads = [];
      const match = matches[index];
      const {image}=photo, box=match?.box||photo.box;
      const date = match?.dateArea ? await readDate(worker,image,box,match) : "";
      if(date)reads.push(date);
      const preferred = matches[index]?.angle || 0;
      const variants = [() => coinCanvas(image, box, 860, preferred, true), () => image];
      for (const angle of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
        if (angle || preferred) variants.push(() => coinCanvas(image, box, 700, angle, true));
      }
      for (const view of variants) {
        if (expired) return;
        const { data } = await worker.recognize(view());
        if (data.confidence >= 43) reads.push(data.text);
        const first = interpret([reads]).candidati[0];
        if ((first?.anno && (matches[index] || first.paese || first.valore)) ||
            (first?.paese && first.valore)) break;
      }
      sides.push(reads);
    }
    return combineRecognition(sides, matches.filter(Boolean));
  };
  try {
    return await Promise.race([scan(), new Promise((_, reject) => {
      timer = setTimeout(() => {
        expired = true;
        reject(new Error("La lettura richiede troppo tempo. Riprova con foto più ravvicinate."));
      }, 90000);
    })]);
  } finally {
    clearTimeout(timer);
    if (worker) await worker.terminate();
  }
}

if (typeof module !== "undefined") module.exports = { interpret, combineRecognition };
