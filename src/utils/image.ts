/**
 * ضغط الصور تلقائياً على المتصفح لتسريع الرفع من الهواتف وتقليل استهلاك التخزين السحابي والمحلي.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح.');
  }

  const dataUrl = await readFileAsDataUrl(file);

  // Skip canvas re-encoding for very small images (< 180 KB)
  if (file.size <= 180 * 1024) {
    return dataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('تعذر قراءة ملف الصورة.'));
    };
    reader.onerror = () => reject(new Error('حدث خطأ أثناء قراءة الصورة.'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذر فك ترميز الصورة المحددة.'));
    el.src = src;
  });
}

/**
 * ضغط صارم إلى JPEG بحجم خفيف متوافق مع الفحص البصري والرفع السريع إلى Supabase Storage.
 */
export async function compressImageForCloud(
  file: File,
  maxDataUrlLength = 260000
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(rawDataUrl);

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1024, quality: 0.76 },
    { maxDim: 860, quality: 0.68 },
    { maxDim: 720, quality: 0.62 },
    { maxDim: 640, quality: 0.56 },
    { maxDim: 560, quality: 0.5 },
    { maxDim: 480, quality: 0.45 },
    { maxDim: 360, quality: 0.38 },
  ];

  for (const step of attempts) {
    const scale = Math.min(1, step.maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('متصفحك لا يدعم ضغط الصور حالياً.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const out = canvas.toDataURL('image/jpeg', step.quality);
    if (
      out.length <= maxDataUrlLength &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(out)
    ) {
      return out;
    }
  }

  throw new Error('حجم الصورة كبير جداً بعد الضغط، يرجى اختيار صورة أبسط.');
}

/**
 * تحويل Data URL مضغوطة (JPEG/PNG/WEBP) إلى Blob لرفعها إلى Supabase Storage.
 */
export function dataUrlToUploadBlob(dataUrl: string): {
  blob: Blob;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
} {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) {
    throw new Error('صيغة الصورة غير صالحة للرفع. يُسمح فقط بـ JPG / PNG / WEBP.');
  }

  const rawMime = match[1].toLowerCase();
  const contentType: 'image/jpeg' | 'image/png' | 'image/webp' =
    rawMime === 'image/png'
      ? 'image/png'
      : rawMime === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';
  const ext: 'jpg' | 'png' | 'webp' =
    contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';

  const binStr = atob(match[2]);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }

  const blob = new Blob([bytes], { type: contentType });
  if (blob.size > 5 * 1024 * 1024) {
    throw new Error('حجم الصورة المضغوطة يتجاوز الحد الأقصى المسموح للرفع (5 ميغابايت).');
  }

  return { blob, contentType, ext };
}
