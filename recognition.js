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

function rotated(image, angle) {
  const canvas = document.createElement("canvas");
  const sideways = angle === 90 || angle === 270;
  canvas.width = sideways ? image.height : image.width;
  canvas.height = sideways ? image.width : image.height;
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle * Math.PI / 180);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  return canvas;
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
    const sides = [], visualValues = new Set();
    for (const [index, src] of photos.entries()) {
      onProgress(index === 0 ? "Lettura del fronte…" : "Lettura del retro…");
      const image = new Image();
      image.src = src;
      await image.decode();
      const visualValue = visualDenomination(coinDescriptor(image), references);
      if (visualValue) visualValues.add(visualValue);
      const reads = [];
      for (const angle of [0, 90, 270, 180]) {
        if (expired) return;
        const { data } = await worker.recognize(angle ? rotated(image, angle) : image);
        if (data.confidence >= 45) reads.push(data.text);
        const first = interpret([reads]).candidati[0];
        if (first?.anno && (first.paese || first.valore) || first?.paese && first.valore) break;
      }
      sides.push(reads);
    }
    const result = interpret(sides);
    if (visualValues.size === 1) {
      const value = [...visualValues][0];
      const candidate = result.candidati[0];
      if (!candidate?.valore || candidate.valore === value) {
        const match = { paese: "", anno: "", ...candidate, valore: value,
          motivo: "Taglio compatibile con il lato comune dell’euro. Controlla i dati sulla moneta." };
        result.candidati = [match];
        const missing = [!match.paese && "paese", !match.anno && "anno"].filter(Boolean);
        result.dettaglio = missing.length ? missing.join(", ") + ". Inquadra da vicino le iscrizioni." : "";
      }
    }
    return result;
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

if (typeof module !== "undefined") module.exports = { interpret };
