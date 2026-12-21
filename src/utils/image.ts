/**
 * ضغط الصور تلقائياً على المتصفح لتسريع الرفع من الهواتف وتقليل استهلاك التخزين المحلي.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('تعذر قراءة ملف الصورة.'));
    };
    reader.onerror = () => reject(new Error('حدث خطأ أثناء قراءة الصورة.'));
    reader.readAsDataURL(file);
  });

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

/**
 * ضغط صارم إلى JPEG بحجم متوافق مع قاعدة بيانات Firestore (<= 220,000 حرف Base64).
 */
export async function compressImageForCloud(
  file: File,
  maxDataUrlLength = 195000
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('تعذر قراءة ملف الصورة.'));
    };
    reader.onerror = () => reject(new Error('حدث خطأ أثناء قراءة الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذر فك ترميز الصورة المحددة.'));
    el.src = rawDataUrl;
  });

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 720, quality: 0.62 },
    { maxDim: 640, quality: 0.56 },
    { maxDim: 560, quality: 0.5 },
    { maxDim: 480, quality: 0.45 },
    { maxDim: 400, quality: 0.4 },
    { maxDim: 320, quality: 0.35 },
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
    if (out.length <= maxDataUrlLength && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(out)) {
      return out;
    }
  }

  throw new Error('حجم الصورة كبير جداً بعد الضغط، يرجى اختيار صورة أبسط.');
}

