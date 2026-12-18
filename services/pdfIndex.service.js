const path = require('node:path');
const { Worker } = require('node:worker_threads');
const Document = require('../models/documentModel');
const { indexPages } = require('./pdfEmbedding.service');

let running = false;

function extract(content) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, 'pdfExtract.worker.js'), {
      workerData: content,
      resourceLimits: { maxOldGenerationSizeMb: 256 }
    });

    let settled = false;
    let timedOut = false;

    const finishResolve = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const finishReject = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      finishResolve({ error: 'Pemrosesan PDF melebihi batas waktu. Coba file yang lebih pendek.' });
      void worker.terminate().catch(() => {});
    }, 30000);

    worker.once('message', payload => {
      finishResolve(payload);
    });

    worker.once('error', error => {
      finishReject(error);
    });

    worker.once('exit', code => {
      clearTimeout(timer);
      if (settled || timedOut) return;
      if (code === 0) {
        finishReject(new Error('Worker keluar tanpa mengirim hasil ekstraksi.'));
      } else {
        finishReject(new Error(`Worker ekstraksi PDF berhenti dengan kode keluar ${code}.`));
      }
    });
  });
}

exports.processPending = async () => {
  if (running) return;
  running = true;
  try {
    let pending;
    while ((pending = Document.getPending()[0])) {
      const content = Document.getPdf(pending.id);
      let result;

      try {
        result = await extract(content);
      } catch (error) {
        console.error(`[pdfExtract] Dokumen ${pending.id} (${pending.revision}) gagal:`, error);
        const detail = error?.message ? ` (${error.message})` : '';
        result = { error: `PDF tidak dapat diproses${detail}. Pastikan file bisa dibuka dan berisi teks.` };
      }

      if (!result || typeof result !== 'object') {
        result = { error: 'Hasil ekstraksi PDF tidak valid.' };
      }

      if (result.pages && Document.getDocumentById(pending.id)?.pdf_revision === pending.revision) {
        try {
          result.index = await indexPages(result.pages);
        } catch (error) {
          console.error(`[pdfEmbedding] Dokumen ${pending.id} gagal diindeks (fallback keyword aktif):`, error);
        }
      }

      Document.finishPdf(pending.id, pending.revision, result);
    }
  } catch (error) {
    console.error('Antrean pemrosesan PDF gagal.', error);
  } finally {
    running = false;
  }
};
