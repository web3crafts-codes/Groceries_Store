'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { useStore } from '@/context/StoreContext';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { AuthModal } from '@/components/ui/AuthModal';
import {
  Camera,
  CameraOff,
  ScanBarcode,
  Search,
  ShoppingCart,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Sparkles,
  ImagePlus,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { BarcodeLookupResult } from '@/app/api/barcode/[code]/route';

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.QR_CODE,
];

/**
 * Validates EAN-8, UPC-A (12), and EAN-13 check digits so corrupted/partial
 * camera reads of retail barcodes are rejected before lookup.
 */
function isValidRetailBarcode(raw: string): boolean {
  const code = raw.trim();
  if (!code || code.length < 4) return false;
  if (!/^\d+$/.test(code)) {
    // Allow alphanumeric QR / Code-128 IDs
    return code.length >= 4;
  }
  if (code.length !== 8 && code.length !== 12 && code.length !== 13) {
    // Non-standard numeric length (e.g. partial 9/10/11-digit misread)
    return code.length >= 6 && code.length <= 14 ? false : true;
  }

  const digits = code.split('').map(Number);
  const check = digits[digits.length - 1];
  const body = digits.slice(0, -1);

  let sum = 0;
  if (code.length === 13) {
    for (let i = 0; i < body.length; i++) {
      sum += body[i] * (i % 2 === 0 ? 1 : 3);
    }
  } else {
    // EAN-8 & UPC-A: odd positions from right (even from left when reversed) x3
    for (let i = 0; i < body.length; i++) {
      const fromRight = body.length - i;
      sum += body[i] * (fromRight % 2 === 1 ? 3 : 1);
    }
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === check;
}

export default function BarcodeScannerPage() {
  const { categories, products, refreshStore } = useStore();
  const { addToCart } = useCart();
  const { user } = useAuth();
  const { showToast } = useToast();

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const productPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

  // Live multi-frame consensus buffer (requires 2 matching reads before accepting)
  const lastReadRef = useRef<{ code: string; count: number; ts: number }>({
    code: '',
    count: 0,
    ts: 0,
  });

  const [isScanning, setIsScanning] = useState(false);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [activeCameraIdx, setActiveCameraIdx] = useState<number>(0);
  const [scanTimedOut, setScanTimedOut] = useState(false);
  const [isDecodingPhoto, setIsDecodingPhoto] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSearchingImages, setIsSearchingImages] = useState(false);
  const [uploadMode, setUploadMode] = useState<'auto' | 'gemini-only'>('auto');
  const [pendingRawFile, setPendingRawFile] = useState<File | null>(null);
  const [studioFailReason, setStudioFailReason] = useState<string | null>(null);
  const [webImages, setWebImages] = useState<Array<{ url: string; title: string; source: string }>>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [result, setResult] = useState<BarcodeLookupResult | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState(false);

  // Editable form state
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('1 pack');
  const [categoryId, setCategoryId] = useState('cat_daily_groceries');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [stock, setStock] = useState('25');
  const [imageUrl, setImageUrl] = useState('');
  const [description, setDescription] = useState('');

  const stopCamera = async () => {
    try {
      if (scannerRef.current && scannerRef.current.isScanning) {
        await scannerRef.current.stop();
      }
    } catch {
      // ignore stop errors
    } finally {
      setIsScanning(false);
    }
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const getScanner = () => {
    if (!scannerRef.current) {
      scannerRef.current = new Html5Qrcode('barcode-reader', {
        verbose: false,
        formatsToSupport: SUPPORTED_FORMATS,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
    }
    return scannerRef.current;
  };

  const resetScannerState = () => {
    setResult(null);
    setIsEditingExisting(false);
    setWebImages([]);
    setManualCode('');
    lastReadRef.current = { code: '', count: 0, ts: 0 };
  };

  const lookupBarcode = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setManualCode(clean);
    setIsLookingUp(true);
    setResult(null);
    setIsEditingExisting(false);
    setWebImages([]);

    try {
      const res = await fetch(`/api/barcode/${encodeURIComponent(clean)}?t=${Date.now()}`, {
        cache: 'no-store',
      });
      const data: BarcodeLookupResult = await res.json();
      setResult(data);

      setName(data.name || '');
      setUnit(data.unit || '1 pack');
      setPrice(data.price ? String(data.price) : '');
      setMrp(data.mrp ? String(data.mrp) : '');
      setStock(typeof data.stockQuantity === 'number' ? String(data.stockQuantity) : '25');
      setImageUrl(data.imageUrl || '');
      setDescription(data.description || `Barcode: ${clean}`);

      if (data.source === 'store' && data.categoryHint) {
        setCategoryId(data.categoryHint);
      } else if (
        data.categoryHint.toLowerCase().includes('soap') ||
        data.categoryHint.toLowerCase().includes('bath')
      ) {
        setCategoryId('cat_bath_soap');
      } else if (
        data.categoryHint.toLowerCase().includes('tooth') ||
        data.categoryHint.toLowerCase().includes('oral')
      ) {
        setCategoryId('cat_oral_care');
      } else if (
        data.categoryHint.toLowerCase().includes('snack') ||
        data.categoryHint.toLowerCase().includes('biscuit')
      ) {
        setCategoryId('cat_snacks');
      } else if (
        data.categoryHint.toLowerCase().includes('dairy') ||
        data.categoryHint.toLowerCase().includes('milk')
      ) {
        setCategoryId('cat_dairy');
      } else {
        setCategoryId('cat_daily_groceries');
      }

      if (data.source === 'store') {
        showToast(`Already in database: ${data.name} (₹${data.price})`, 'success');
      } else if (data.found && data.price) {
        showToast(`Found on API: ${data.name} (₹${data.price})`, 'success');
      } else if (data.found) {
        showToast(`Found "${data.name}" — enter selling price to add to store.`, 'info');
        setTimeout(() => priceInputRef.current?.focus(), 100);
      } else {
        showToast('Not found in APIs — enter product name & price to add to store.', 'info');
        setTimeout(() => nameInputRef.current?.focus(), 100);
      }
    } catch {
      showToast('Failed to look up barcode. Check your internet connection.', 'error');
    } finally {
      setIsLookingUp(false);
    }
  };

  const openManualProductForm = (prefillCode?: string) => {
    const fallbackCode =
      prefillCode?.trim() || manualCode.trim() || `DK-${Date.now().toString().slice(-6)}`;
    setManualCode(fallbackCode);
    setIsEditingExisting(false);
    setResult({
      found: false,
      source: 'none',
      barcode: fallbackCode,
      name: '',
      brand: '',
      unit: '1 pack',
      categoryHint: '',
      description: `Barcode: ${fallbackCode}`,
      imageUrl: '',
      price: null,
      mrp: null,
    });
    setName('');
    setPrice('');
    setMrp('');
    setStock('25');
    setImageUrl('');
    setDescription(`Barcode: ${fallbackCode}`);
    setTimeout(() => nameInputRef.current?.focus(), 100);
  };

  const startCamera = async (overrideIdx?: number) => {
    setCameraError(null);
    setScanTimedOut(false);
    lastReadRef.current = { code: '', count: 0, ts: 0 };

    if (
      typeof window !== 'undefined' &&
      !window.isSecureContext &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      setCameraError(
        'Live video stream requires HTTPS (or Chrome flag enabled). Use "Take Photo / Upload" below!'
      );
      return;
    }

    try {
      await stopCamera();
      const scanner = getScanner();
      setIsScanning(true);
      setTimeout(() => setScanTimedOut(true), 6000);

      // Multi-frame consensus + check-digit validation eliminates random wrong-number scans
      const onFrameDecoded = async (decodedText: string) => {
        const clean = decodedText.trim();
        if (!isValidRetailBarcode(clean)) return;

        const now = Date.now();
        const prev = lastReadRef.current;
        if (prev.code === clean && now - prev.ts < 1500) {
          prev.count += 1;
          prev.ts = now;
        } else {
          lastReadRef.current = { code: clean, count: 1, ts: now };
        }

        if (lastReadRef.current.count >= 2) {
          lastReadRef.current = { code: '', count: 0, ts: 0 };
          await stopCamera();
          await lookupBarcode(clean);
        }
      };

      let camList = cameras;
      if (camList.length === 0) {
        try {
          const detected = await Html5Qrcode.getCameras();
          if (detected && detected.length > 0) {
            camList = detected.map((c, i) => ({
              id: c.id,
              label: c.label || `Camera ${i + 1}`,
            }));
            setCameras(camList);
          }
        } catch {
          // Fallback to facingMode
        }
      }

      if (camList.length > 0) {
        let targetIdx = typeof overrideIdx === 'number' ? overrideIdx : -1;
        if (targetIdx < 0) {
          const backIdx = camList.findIndex(
            c => /back|rear|environment/i.test(c.label) && !/front|user|selfie/i.test(c.label)
          );
          targetIdx = backIdx >= 0 ? backIdx : camList.length > 1 ? camList.length - 1 : 0;
        }
        setActiveCameraIdx(targetIdx);
        await scanner.start(camList[targetIdx].id, { fps: 12, aspectRatio: 1.5 }, onFrameDecoded, () => {});
      } else {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 12, aspectRatio: 1.5 },
          onFrameDecoded,
          () => {}
        );
      }
    } catch (err: any) {
      setIsScanning(false);
      setCameraError(
        err?.message ||
          'Could not access live camera. Allow camera permission or use "Take Photo / Upload" below.'
      );
    }
  };

  const decodeWithCanvasPasses = async (file: File): Promise<string | null> => {
    const scanner = getScanner();

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const Detector = (window as unknown as {
          BarcodeDetector: new (opts?: { formats: string[] }) => {
            detect: (img: ImageBitmap) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector;
        const detector = new Detector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'],
        });
        const bitmap = await createImageBitmap(file);
        const found = await detector.detect(bitmap);
        bitmap.close();
        const valid = found.find(f => f.rawValue && isValidRetailBarcode(f.rawValue))?.rawValue;
        if (valid) return valid;
      } catch {
        // Fallback to html5-qrcode passes
      }
    }

    try {
      const direct = await scanner.scanFile(file, false);
      if (direct && isValidRetailBarcode(direct)) return direct;
    } catch {
      // Continue to canvas passes
    }

    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });

      const crops = [
        { sx: 0, sy: 0, sw: img.width, sh: img.height, contrast: 1.4 },
        { sx: img.width * 0.15, sy: img.height * 0.25, sw: img.width * 0.7, sh: img.height * 0.5, contrast: 1.7 },
        { sx: img.width * 0.1, sy: img.height * 0.35, sw: img.width * 0.8, sh: img.height * 0.4, contrast: 2.0 },
      ];

      for (const c of crops) {
        const canvas = document.createElement('canvas');
        const targetW = Math.min(1200, Math.max(600, Math.round(c.sw)));
        const targetH = Math.round((c.sh / c.sw) * targetW);
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.filter = `grayscale(100%) contrast(${c.contrast})`;
        ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, targetW, targetH);

        const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.95));
        if (!blob) continue;
        const processedFile = new File([blob], 'crop.jpg', { type: 'image/jpeg' });

        try {
          const decoded = await scanner.scanFile(processedFile, false);
          if (decoded && isValidRetailBarcode(decoded)) return decoded;
        } catch {
          // Try next crop
        }
      }
    } finally {
      URL.revokeObjectURL(imgUrl);
    }

    return null;
  };

  const captureLiveVideoFrame = async () => {
    const video = document.querySelector('#barcode-reader video') as HTMLVideoElement | null;
    if (!video || video.readyState < 2) {
      openManualProductForm();
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      openManualProductForm();
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.95));
    if (!blob) {
      openManualProductForm();
      return;
    }
    setIsDecodingPhoto(true);
    try {
      const frameFile = new File([blob], 'live-frame.jpg', { type: 'image/jpeg' });
      const decoded = await decodeWithCanvasPasses(frameFile);
      await stopCamera();
      if (decoded) {
        await lookupBarcode(decoded);
      } else {
        showToast('Could not read bars — enter product name & price below.', 'info');
        openManualProductForm();
      }
    } finally {
      setIsDecodingPhoto(false);
    }
  };

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    setIsDecodingPhoto(true);
    try {
      await stopCamera();
      const decodedText = await decodeWithCanvasPasses(file);
      if (decodedText) {
        await lookupBarcode(decodedText);
      } else {
        showToast('Could not read barcode from photo — enter details manually below.', 'info');
        openManualProductForm();
      }
    } finally {
      setIsDecodingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const convertFileToWebp = async (file: File): Promise<File> => {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });
      const size = 800;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);

      const scale = Math.min((size * 0.88) / img.width, (size * 0.88) / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);

      const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/webp', 0.85));
      if (!blob) return file;
      return new File([blob], 'product.webp', { type: 'image/webp' });
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  };

  const handleProductPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user || !supabase) {
      showToast('Please sign in first to upload product images.', 'info');
      setIsAuthOpen(true);
      return;
    }

    setIsUploadingImage(true);
    setPendingRawFile(null);
    setStudioFailReason(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setIsAuthOpen(true);
        return;
      }

      // If user clicked "AI Remove BG" directly, go straight to studio cutout/generation
      if (uploadMode === 'gemini-only') {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('name', name.trim());
        fd.append('barcode', result?.barcode || manualCode.trim() || 'product');
        fd.append('mode', 'gemini-only');

        const res = await fetch('/api/images/smart-resolve', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        const data = await res.json();
        if (!res.ok || !data.processed) {
          setPendingRawFile(file);
          setStudioFailReason(data.error || 'Could not generate a studio packshot.');
          showToast('Studio processing failed — choose whether to use your original photo.', 'info');
        } else {
          setImageUrl(data.url);
          const kb = Math.round((data.bytes || 0) / 1024);
          showToast(`Generated studio packshot (${kb} KB WebP) & saved!`, 'success');
        }
        return;
      }

      // Step 1: Recognize product name/unit from the snap if not already filled
      let queryName = name.trim();
      if (!queryName) {
        const recFd = new FormData();
        recFd.append('file', file);
        const recRes = await fetch('/api/images/recognize', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: recFd,
        });
        if (recRes.ok) {
          const rec = await recRes.json();
          if (rec.recognized && rec.name) {
            queryName = rec.searchQuery || rec.name;
            setName(rec.name);
            if (rec.unit && unit === '1 pack') setUnit(rec.unit);
            showToast(`Recognized: ${rec.name} — finding web images...`, 'success');
          }
        }
      }

      // Step 2: Search multiple web images (4-6 options) so user can pick the best
      if (queryName) {
        setIsSearchingImages(true);
        const searchRes = await fetch(`/api/images/search?q=${encodeURIComponent(queryName)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setIsSearchingImages(false);
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const list = searchData.images || [];
          if (list.length > 0) {
            setWebImages(list);
            setPendingRawFile(file);
            showToast(`Found ${list.length} product images! Tap one to save as WebP, or generate studio AI.`, 'success');
            return;
          }
        }
      }

      // Step 3: If no web images found, try studio cutout/generation
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', queryName);
      fd.append('barcode', result?.barcode || manualCode.trim() || 'product');
      fd.append('mode', 'gemini-only');

      const res = await fetch('/api/images/smart-resolve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.processed) {
        setPendingRawFile(file);
        setStudioFailReason(data.error || 'No web images found and studio generation failed.');
        showToast('Choose whether to use your original photo directly.', 'info');
      } else {
        setImageUrl(data.url);
        const kb = Math.round((data.bytes || 0) / 1024);
        showToast(`Generated studio packshot (${kb} KB WebP) & saved!`, 'success');
      }
    } catch {
      setPendingRawFile(file);
      setStudioFailReason('Network error while processing sample photo.');
    } finally {
      setIsUploadingImage(false);
      setIsSearchingImages(false);
      if (productPhotoInputRef.current) productPhotoInputRef.current.value = '';
    }
  };

  const handleGenerateStudioFromPending = async () => {
    if (!pendingRawFile || !user || !supabase) {
      productPhotoInputRef.current?.click();
      return;
    }
    setIsUploadingImage(true);
    setStudioFailReason(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setIsAuthOpen(true);
        return;
      }
      const fd = new FormData();
      fd.append('file', pendingRawFile);
      fd.append('name', name.trim());
      fd.append('barcode', result?.barcode || manualCode.trim() || 'product');
      fd.append('mode', 'gemini-only');

      const res = await fetch('/api/images/smart-resolve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.processed) {
        setStudioFailReason(data.error || 'Could not generate a studio packshot.');
        showToast('Studio generation failed — choose whether to use your original photo.', 'info');
      } else {
        setImageUrl(data.url);
        setWebImages([]);
        setPendingRawFile(null);
        const kb = Math.round((data.bytes || 0) / 1024);
        showToast(`Generated studio packshot (${kb} KB WebP) & saved!`, 'success');
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleUseOriginalRawPhoto = async () => {
    if (!pendingRawFile || !user || !supabase) return;
    setIsUploadingImage(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) return;

      const webpFile = await convertFileToWebp(pendingRawFile);
      const fd = new FormData();
      fd.append('file', webpFile);
      fd.append('barcode', result?.barcode || manualCode.trim() || 'product');

      const res = await fetch('/api/images/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setImageUrl(data.url);
        setPendingRawFile(null);
        setStudioFailReason(null);
        const kb = Math.round((data.bytes || 0) / 1024);
        showToast(`Saved original photo as WebP (${kb} KB)!`, 'success');
      } else {
        showToast(data.error || 'Could not upload original photo.', 'error');
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSearchWebImages = async () => {
    const q = name.trim() || result?.barcode || manualCode.trim();
    if (!q) {
      showToast('Enter a product name first to search images.', 'info');
      return;
    }
    if (!user || !supabase) {
      showToast('Please sign in as an Admin to search product images.', 'info');
      setIsAuthOpen(true);
      return;
    }
    setIsSearchingImages(true);
    setWebImages([]);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setIsAuthOpen(true);
        return;
      }
      const res = await fetch(`/api/images/search?q=${encodeURIComponent(q)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Admin access required to search images.', 'error');
        return;
      }
      const list = data.images || [];
      setWebImages(list);
      if (list.length === 0) {
        showToast('No public images found — snap a photo to auto-convert to WebP!', 'info');
      }
    } catch {
      showToast('Failed to search web images.', 'error');
    } finally {
      setIsSearchingImages(false);
    }
  };

  const handlePickWebImage = async (remoteUrl: string) => {
    if (!user || !supabase) {
      setImageUrl(remoteUrl);
      showToast('Selected image URL (sign in to store a copy in Supabase).', 'info');
      return;
    }
    setIsUploadingImage(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setImageUrl(remoteUrl);
        return;
      }
      const res = await fetch('/api/images/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sourceUrl: remoteUrl,
          barcode: result?.barcode || manualCode.trim() || 'product',
        }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setImageUrl(data.url);
        setWebImages([]);
        showToast('Saved product image to your Supabase Storage!', 'success');
      } else {
        setImageUrl(remoteUrl);
      }
    } catch {
      setImageUrl(remoteUrl);
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSaveToStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result?.barcode && !manualCode.trim()) {
      showToast('Scan or enter a barcode first.', 'error');
      return;
    }
    if (!user || !supabase) {
      showToast('Please sign in first to save products to the database.', 'info');
      setIsAuthOpen(true);
      return;
    }
    if (!name.trim() || !price || Number(price) <= 0) {
      showToast('Please enter a product name and selling price (₹).', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setIsAuthOpen(true);
        setIsSaving(false);
        return;
      }

      const res = await fetch('/api/barcode/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          barcode: result?.barcode || manualCode.trim(),
          name: name.trim(),
          category_id: categoryId,
          unit: unit.trim() || '1 pack',
          price: Number(price),
          compare_at_price: mrp ? Number(mrp) : null,
          stock_quantity: Number(stock) || 25,
          image_url: imageUrl.trim(),
          description: description.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error || 'Could not save product.', 'error');
      } else {
        const wasExisting = result?.source === 'store';
        showToast(
          wasExisting
            ? `Updated "${name}" (₹${price}) in your database!`
            : `Added "${name}" to your database!`,
          'success'
        );
        await refreshStore();
        setIsEditingExisting(false);
        if (payload.product) {
          setResult(prev =>
            prev
              ? {
                  ...prev,
                  found: true,
                  source: 'store',
                  name: payload.product.name,
                  price: Number(payload.product.price),
                  mrp: payload.product.compare_at_price
                    ? Number(payload.product.compare_at_price)
                    : Number(payload.product.price),
                  stockQuantity: Number(payload.product.stock_quantity),
                  storeProductId: payload.product.id,
                  storeSlug: payload.product.slug,
                  imageUrl: payload.product.image_url,
                }
              : prev
          );
        }
      }
    } catch {
      showToast('Network error while saving product.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const matchingStoreProduct = result?.storeProductId
    ? products.find(p => p.id === result.storeProductId)
    : undefined;

  const isExistingInStore = result?.source === 'store';

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#174D24] hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Store</span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
            <ScanBarcode className="w-6 h-6 text-[#174D24]" />
            <span>Barcode &amp; QR Product Scanner</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Scans your store database first, then public APIs, or opens quick manual entry if unlisted.
          </p>
        </div>
      </div>

      {/* Scanner Box */}
      <div className="bg-white rounded-3xl border border-[#E7E0D3] shadow-sm p-4 sm:p-6 space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoScan}
          className="hidden"
        />

        {cameraError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{cameraError}</span>
          </div>
        )}

        <div className="relative rounded-2xl overflow-hidden bg-slate-950 min-h-[240px] flex flex-col items-center justify-center">
          <div id="barcode-reader" className="w-full" />
          {!isScanning && (
            <div className="p-6 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-[#174D24] text-[#FACC15] flex items-center justify-center mx-auto">
                <Camera className="w-7 h-7" />
              </div>
              <div className="text-sm font-bold text-white">
                Scan any product barcode or QR code
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Uses 2-frame verification &amp; check-digit validation for accurate reads.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="px-5 py-2.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-md transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>Start Live Camera</span>
                </button>
                <button
                  type="button"
                  disabled={isDecodingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 bg-[#FACC15] hover:bg-yellow-300 text-[#174D24] rounded-full text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-md transition-colors disabled:opacity-60"
                >
                  {isDecodingPhoto ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                  <span>{isDecodingPhoto ? 'Reading Photo...' : 'Take Photo / Upload'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {isScanning && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                disabled={isDecodingPhoto}
                onClick={captureLiveVideoFrame}
                className="px-5 py-2 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              >
                {isDecodingPhoto ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                <span>Capture Frame &amp; Detect</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await stopCamera();
                  openManualProductForm();
                }}
                className="px-5 py-2 bg-[#FACC15] hover:bg-yellow-300 text-[#174D24] rounded-full text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <span>Enter Name &amp; Price Manually</span>
              </button>
              {cameras.length > 1 && (
                <button
                  type="button"
                  onClick={async () => {
                    const nextIdx = (activeCameraIdx + 1) % cameras.length;
                    await startCamera(nextIdx);
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" />
                  <span>Switch Camera ({activeCameraIdx + 1}/{cameras.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              >
                <CameraOff className="w-4 h-4" />
                <span>Stop</span>
              </button>
            </div>
            {scanTimedOut && (
              <div className="text-center text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                Barcode not detected yet? Click <strong>Capture Frame &amp; Detect</strong> or{' '}
                <button
                  type="button"
                  onClick={async () => {
                    await stopCamera();
                    openManualProductForm();
                  }}
                  className="underline font-bold text-[#174D24]"
                >
                  open Product Name &amp; Price form
                </button>
                .
              </div>
            )}
          </div>
        )}

        {/* Manual Barcode Lookup */}
        <form
          onSubmit={e => {
            e.preventDefault();
            lookupBarcode(manualCode);
          }}
          className="flex gap-2 pt-1"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={manualCode}
              onChange={e => setManualCode(e.target.value)}
              placeholder="Or type / scan barcode number (e.g. 3017620422003)"
              className="w-full h-11 pl-10 pr-3 rounded-full border border-[#E7E0D3] bg-[#FAF7F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
            />
          </div>
          <button
            type="submit"
            disabled={isLookingUp || !manualCode.trim()}
            className="px-5 h-11 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs sm:text-sm font-bold disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
          >
            {isLookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>Detect</span>
          </button>
        </form>
      </div>

      {/* STATE A: Product ALREADY Exists in Store Database */}
      {result && isExistingInStore && !isEditingExisting && (
        <div className="bg-white rounded-3xl border-2 border-[#174D24]/40 shadow-sm p-5 sm:p-6 space-y-5 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-6 h-6 text-[#174D24]" />
              <div>
                <h2 className="text-base sm:text-lg font-black text-[#174D24]">
                  Already Available in Your Database
                </h2>
                <div className="text-xs text-slate-500">
                  Barcode: <span className="font-mono font-bold">{result.barcode}</span> • Stock:{' '}
                  <span className="font-bold text-slate-800">{stock} units</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={resetScannerState}
              className="px-3.5 py-1.5 rounded-full bg-[#F3EDE2] hover:bg-[#E8F0DC] text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Scan Next</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="w-32 h-32 rounded-2xl border border-[#E7E0D3] bg-[#FAF7F0] overflow-hidden flex items-center justify-center shrink-0">
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt={name} className="w-full h-full object-contain p-2" />
              ) : (
                <ScanBarcode className="w-10 h-10 text-slate-300" />
              )}
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2">
              <h3 className="text-lg font-black text-slate-900">{name}</h3>
              <div className="text-xs text-slate-500 font-medium">{unit}</div>
              <div className="flex items-baseline justify-center sm:justify-start gap-2">
                <span className="text-2xl font-black text-[#174D24]">₹{Number(price || 0).toFixed(0)}</span>
                {mrp && Number(mrp) > Number(price || 0) && (
                  <span className="text-sm text-slate-400 line-through">MRP ₹{Number(mrp).toFixed(0)}</span>
                )}
              </div>

              <div className="flex flex-wrap justify-center sm:justify-start gap-2.5 pt-2">
                {matchingStoreProduct && (
                  <button
                    type="button"
                    onClick={() => {
                      addToCart(matchingStoreProduct, 1);
                      showToast(`Added ${matchingStoreProduct.name} to cart`, 'success');
                    }}
                    className="px-5 py-2.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-md"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>Add to Cart</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsEditingExisting(true)}
                  className="px-5 py-2.5 bg-[#F3EDE2] hover:bg-[#E8F0DC] text-[#174D24] border border-[#E7E0D3] rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <Pencil className="w-4 h-4" />
                  <span>Edit Price / Details</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STATE B: New Product (or Editing Existing Product) */}
      {result && (!isExistingInStore || isEditingExisting) && (
        <form
          onSubmit={handleSaveToStore}
          className="bg-white rounded-3xl border border-[#E7E0D3] shadow-sm p-4 sm:p-6 space-y-5 animate-fade-in"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              {result.found && result.price ? (
                <CheckCircle2 className="w-5 h-5 text-[#174D24]" />
              ) : (
                <AlertCircle className="w-5 h-5 text-amber-500" />
              )}
              <div>
                <h2 className="text-base font-black text-slate-900">
                  {isExistingInStore
                    ? 'Update Existing Store Product'
                    : result.found && result.price
                    ? 'Product & Price Found — Review & Add to Store'
                    : result.found
                    ? 'Product Found on API — Enter Price to Add'
                    : 'Not Found in Database or APIs — Add Product Details'}
                </h2>
                <div className="text-xs text-slate-500">
                  Barcode: <span className="font-mono font-bold">{result.barcode}</span> • Source:{' '}
                  <span className="font-semibold uppercase">
                    {result.source === 'store'
                      ? 'Your Store Database'
                      : result.source === 'none'
                      ? 'Manual Entry'
                      : result.source}
                  </span>
                </div>
              </div>
            </div>

            {isExistingInStore && (
              <button
                type="button"
                onClick={() => setIsEditingExisting(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
            {/* Image Preview + Reject + AI Remove BG / Web Search */}
            <div className="sm:col-span-4 flex flex-col items-center gap-2.5">
              <input
                ref={productPhotoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleProductPhotoUpload}
                className="hidden"
              />
              <div className="relative w-full aspect-square max-w-[200px] rounded-2xl border border-[#E7E0D3] bg-[#FAF7F0] overflow-hidden flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl || '/images/blank-product.svg'}
                  alt={name || 'Blank product placeholder'}
                  className="w-full h-full object-contain p-2"
                />
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl('');
                      showToast('Image rejected — snap your own photo or save with blank default.', 'info');
                    }}
                    title="Reject this image"
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-md transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {!imageUrl && !pendingRawFile && (
                <div className="text-[10px] text-slate-500 text-center">
                  Blank default — snap a photo or search web
                </div>
              )}

              {pendingRawFile && studioFailReason && (
                <div className="w-full max-w-[230px] bg-amber-50 border border-amber-300 rounded-2xl p-2.5 space-y-2 text-center">
                  <div className="text-[11px] font-bold text-amber-900">
                    Studio AI conversion failed
                  </div>
                  <div className="text-[10px] text-amber-800 leading-snug">
                    {studioFailReason}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-700">
                    Use your original photo directly?
                  </div>
                  <div className="flex gap-1.5 justify-center">
                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={handleUseOriginalRawPhoto}
                      className="px-2.5 py-1 bg-[#174D24] text-white rounded-full text-[10px] font-bold"
                    >
                      Yes, Use Original
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingRawFile(null);
                        setStudioFailReason(null);
                      }}
                      className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 rounded-full text-[10px] font-bold"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5 w-full max-w-[200px]">
                <button
                  type="button"
                  disabled={isUploadingImage}
                  onClick={() => {
                    setUploadMode('auto');
                    productPhotoInputRef.current?.click();
                  }}
                  className="w-full py-2 px-3 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-[11px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isUploadingImage ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{isUploadingImage ? 'Recognizing & Searching...' : 'Snap Sample (Recognize + Web)'}</span>
                </button>

                <button
                  type="button"
                  disabled={isUploadingImage}
                  onClick={() => {
                    setUploadMode('gemini-only');
                    productPhotoInputRef.current?.click();
                  }}
                  className="w-full py-2 px-3 bg-[#E8F0DC] hover:bg-[#d7e5c4] text-[#174D24] border border-[#174D24]/25 rounded-full text-[11px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Remove BG (Gemini)</span>
                </button>

                <button
                  type="button"
                  disabled={isSearchingImages}
                  onClick={handleSearchWebImages}
                  className="w-full py-2 px-3 bg-[#F3EDE2] hover:bg-[#E8F0DC] text-[#174D24] border border-[#E7E0D3] rounded-full text-[11px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isSearchingImages ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>{isSearchingImages ? 'Searching...' : 'Find Web Images (4-6 Options)'}</span>
                </button>
              </div>

              {webImages.length > 0 && (
                <div className="w-full max-w-[260px] bg-[#FAF7F0] p-2.5 rounded-2xl border border-[#E7E0D3] space-y-2">
                  <div className="text-[11px] font-bold text-[#174D24] text-center">
                    Pick the best product photo (saves as WebP):
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {webImages.slice(0, 6).map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handlePickWebImage(img.url)}
                        className="group relative aspect-square rounded-xl bg-white border border-[#E7E0D3] hover:border-[#174D24] overflow-hidden p-1 shadow-xs"
                        title={`${img.title} (${img.source})`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.url}
                          alt={img.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                        />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={isUploadingImage}
                    onClick={handleGenerateStudioFromPending}
                    className="w-full py-1.5 px-2.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-[10px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>None Match? Generate Studio Image from Snap</span>
                  </button>
                </div>
              )}
            </div>

            {/* Editable Fields */}
            <div className="sm:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Product Name *
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Colgate Strong Teeth 150g"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24] ${
                    !result.found && !name ? 'border-amber-400 bg-amber-50/40' : 'border-[#E7E0D3]'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Selling Price (₹) *
                </label>
                <input
                  ref={priceInputRef}
                  type="number"
                  step="0.01"
                  required
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  placeholder="e.g. 95"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24] ${
                    !price ? 'border-amber-400 bg-amber-50/40' : 'border-[#E7E0D3]'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">MRP (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={mrp}
                  onChange={e => setMrp(e.target.value)}
                  placeholder="e.g. 110"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0D3] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Pack Size / Unit
                </label>
                <input
                  type="text"
                  value={unit}
                  onChange={e => setUnit(e.target.value)}
                  placeholder="e.g. 150g, 1 L, 1 pack"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0D3] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={e => setCategoryId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0D3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
                >
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Stock</label>
                <input
                  type="number"
                  value={stock}
                  onChange={e => setStock(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0D3] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Image URL</label>
                <input
                  type="url"
                  value={imageUrl}
                  onChange={e => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0D3] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-3 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-sm font-bold inline-flex items-center gap-2 shadow-md disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>
                {isExistingInStore ? 'Update Product in Store' : 'Add Product to Store Database'}
              </span>
            </button>
          </div>
        </form>
      )}

      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </div>
  );
}
