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
  ImagePlus,
  Pencil,
  RotateCcw,
  Trash2,
  Scissors,
  Info,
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

function isValidRetailBarcode(raw: string): boolean {
  const code = raw.trim();
  if (!code || code.length < 4) return false;
  if (!/^\d+$/.test(code)) return code.length >= 4;
  if (code.length !== 8 && code.length !== 12 && code.length !== 13) {
    return code.length >= 6 && code.length <= 14 ? false : true;
  }
  const digits = code.split('').map(Number);
  const check = digits[digits.length - 1];
  const body = digits.slice(0, -1);
  let sum = 0;
  if (code.length === 13) {
    for (let i = 0; i < body.length; i++) sum += body[i] * (i % 2 === 0 ? 1 : 3);
  } else {
    for (let i = 0; i < body.length; i++) {
      const fromRight = body.length - i;
      sum += body[i] * (fromRight % 2 === 1 ? 3 : 1);
    }
  }
  return (10 - (sum % 10)) % 10 === check;
}

export default function BarcodeScannerPage() {
  const { categories, products, refreshStore } = useStore();
  const { addToCart } = useCart();
  const { user } = useAuth();
  const { showToast } = useToast();

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const barcodePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const productSnapInputRef = useRef<HTMLInputElement | null>(null);
  const webImagesRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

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
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [manualCode, setManualCode] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  const [scanMode, setScanMode] = useState<'cart' | 'catalog'>('catalog');
  const [matchedStoreProducts, setMatchedStoreProducts] = useState<typeof products>([]);
  const [isMatchingPhoto, setIsMatchingPhoto] = useState(false);
  const posPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [result, setResult] = useState<BarcodeLookupResult | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState(false);

  // Snapshot analysis + 10-20 web images + background removal states
  const [isAnalyzingSnap, setIsAnalyzingSnap] = useState(false);
  const [isSearchingImages, setIsSearchingImages] = useState(false);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [analyzedInfo, setAnalyzedInfo] = useState<{
    name: string;
    category: string;
    searchTerms: string[];
  } | null>(null);
  const [webImages, setWebImages] = useState<Array<{ url: string; title: string; source: string }>>([]);
  const [pendingSnapFile, setPendingSnapFile] = useState<File | null>(null);
  const [bgRemoveError, setBgRemoveError] = useState<string | null>(null);

  // Product Form Fields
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
      // ignore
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

  const getAuthToken = async (): Promise<string | null> => {
    if (!user || !supabase) {
      showToast('Please sign in as Admin to continue.', 'info');
      setIsAuthOpen(true);
      return null;
    }
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token || null;
    if (!token) {
      setIsAuthOpen(true);
      return null;
    }
    return token;
  };

  const resetScanner = () => {
    setResult(null);
    setIsEditingExisting(false);
    setWebImages([]);
    setAnalyzedInfo(null);
    setPendingSnapFile(null);
    setBgRemoveError(null);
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
    setAnalyzedInfo(null);
    setPendingSnapFile(null);
    setBgRemoveError(null);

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
      } else {
        const hint = `${data.categoryHint} ${data.name}`.toLowerCase();
        if (hint.includes('soap') || hint.includes('bath')) setCategoryId('cat_bath_soap');
        else if (hint.includes('tooth') || hint.includes('oral')) setCategoryId('cat_oral_care');
        else if (hint.includes('snack') || hint.includes('biscuit')) setCategoryId('cat_snacks');
        else if (hint.includes('dairy') || hint.includes('milk')) setCategoryId('cat_dairy');
        else setCategoryId('cat_daily_groceries');
      }

      if (data.source === 'store') {
        const storeProd = products.find(p => p.id === data.storeProductId);
        if (scanMode === 'cart' && storeProd) {
          addToCart(storeProd, 1);
          showToast(`Added "${storeProd.name}" (₹${storeProd.price}) to cart!`, 'success');
        } else {
          showToast(`Already in your database: ${data.name}`, 'success');
        }
      } else if (data.found && data.price) {
        showToast(`Found on API: ${data.name} (₹${data.price})`, 'success');
      } else if (data.found) {
        showToast(`Found "${data.name}" — enter selling price below.`, 'info');
        setTimeout(() => priceInputRef.current?.focus(), 100);
      } else {
        showToast('Not found in DB or APIs — enter product details or snap a photo.', 'info');
        setTimeout(() => nameInputRef.current?.focus(), 100);
      }
    } catch {
      showToast('Failed to look up barcode.', 'error');
    } finally {
      setIsLookingUp(false);
    }
  };

  const openManualEntry = (prefillCode?: string) => {
    const code = prefillCode?.trim() || manualCode.trim() || `DK-${Date.now().toString().slice(-6)}`;
    setManualCode(code);
    setIsEditingExisting(false);
    setWebImages([]);
    setAnalyzedInfo(null);
    setPendingSnapFile(null);
    setBgRemoveError(null);
    setResult({
      found: false,
      source: 'none',
      barcode: code,
      name: '',
      brand: '',
      unit: '1 pack',
      categoryHint: '',
      description: `Barcode: ${code}`,
      imageUrl: '',
      price: null,
      mrp: null,
    });
    setName('');
    setPrice('');
    setMrp('');
    setStock('25');
    setImageUrl('');
    setDescription(`Barcode: ${code}`);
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
      setCameraError('Live camera requires HTTPS. Use "Scan Barcode Photo" below.');
      return;
    }

    try {
      await stopCamera();
      const scanner = getScanner();
      setIsScanning(true);
      setTimeout(() => setScanTimedOut(true), 6000);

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
          if (detected?.length) {
            camList = detected.map((c, i) => ({ id: c.id, label: c.label || `Camera ${i + 1}` }));
            setCameras(camList);
          }
        } catch {
          // fallback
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
        await scanner.start({ facingMode: 'environment' }, { fps: 12, aspectRatio: 1.5 }, onFrameDecoded, () => {});
      }
    } catch (err: unknown) {
      setIsScanning(false);
      setCameraError(err instanceof Error ? err.message : 'Could not access live camera.');
    }
  };

  const decodeBarcodeFromFile = async (file: File): Promise<string | null> => {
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
        // fallback
      }
    }

    try {
      const direct = await scanner.scanFile(file, false);
      if (direct && isValidRetailBarcode(direct)) return direct;
    } catch {
      // continue
    }
    return null;
  };

  const handleBarcodePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsDecodingPhoto(true);
    try {
      await stopCamera();
      const decoded = await decodeBarcodeFromFile(file);
      if (decoded) {
        await lookupBarcode(decoded);
      } else {
        showToast('Could not read barcode — enter details manually below.', 'info');
        openManualEntry();
      }
    } finally {
      setIsDecodingPhoto(false);
      if (barcodePhotoInputRef.current) barcodePhotoInputRef.current.value = '';
    }
  };

  const runBroadImageSearch = async (query: string, extraTerms: string[], token: string) => {
    setIsSearchingImages(true);
    setWebImages([]);
    try {
      const termsParam = extraTerms.length ? `&terms=${encodeURIComponent(extraTerms.join('|'))}` : '';
      const res = await fetch(
        `/api/images/search?q=${encodeURIComponent(query)}${termsParam}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Admin access required to search images.', 'error');
        return [];
      }
      const list = data.images || [];
      setWebImages(list);
      if (list.length > 0) {
        setTimeout(() => {
          webImagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
      return list;
    } finally {
      setIsSearchingImages(false);
    }
  };

  const shrinkForUpload = async (file: File): Promise<File> => {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      if (scale >= 1 && file.size < 400_000) return file;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.85));
      return blob ? new File([blob], 'snap.jpg', { type: 'image/jpeg' }) : file;
    } catch {
      return file;
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  };

  // ONE-WAY SNAPSHOT WORKFLOW:
  // 1. Analyze Snapshot -> Name, Category, Unit, Related Search Terms
  // 2. Search broadly for 20+ web images
  // 3. Keep snapshot ready for Remove.bg / Photoroom if none match
  const handleSnapshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    const token = await getAuthToken();
    if (!token) return;

    setIsAnalyzingSnap(true);
    setBgRemoveError(null);
    setWebImages([]);

    try {
      const file = await shrinkForUpload(rawFile);
      setPendingSnapFile(file);

      const recFd = new FormData();
      recFd.append('file', file);
      const recRes = await fetch('/api/images/recognize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: recFd,
      });

      let queryName = name.trim();
      let extraTerms: string[] = [];

      if (recRes.ok) {
        const rec = await recRes.json();
        if (rec.recognized && rec.name) {
          queryName = rec.name;
          extraTerms = rec.searchTerms || [];
          setName(rec.name);
          if (rec.unit && (!unit || unit === '1 pack' || unit === '1 unit')) setUnit(rec.unit);
          if (rec.categoryId) setCategoryId(rec.categoryId);
          setAnalyzedInfo({
            name: rec.name,
            category: rec.category || 'Daily Groceries',
            searchTerms: extraTerms,
          });
          showToast(`Analyzed: ${rec.name} — searching 10–20 images...`, 'success');
        }
      } else {
        const err = await recRes.json().catch(() => null);
        showToast(err?.error || 'Could not analyze snapshot.', 'error');
      }

      if (queryName) {
        const found = await runBroadImageSearch(queryName, extraTerms, token);
        if (found.length > 0) {
          showToast(`Found ${found.length} product images! Tap one to save as WebP.`, 'success');
        } else {
          showToast('No web matches found — use "Remove Background" below.', 'info');
        }
      }
    } finally {
      setIsAnalyzingSnap(false);
      if (productSnapInputRef.current) productSnapInputRef.current.value = '';
    }
  };

  const handlePosPhotoMatch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    const token = await getAuthToken();
    if (!token) return;

    setIsMatchingPhoto(true);
    setMatchedStoreProducts([]);
    try {
      const file = await shrinkForUpload(rawFile);
      const fd = new FormData();
      fd.append('file', file);

      const res = await fetch('/api/images/recognize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        showToast(err?.error || 'Could not recognize product from snapshot.', 'error');
        return;
      }

      const rec = await res.json();
      const queryText = [rec.name, rec.brand, ...(rec.searchTerms || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const words = Array.from(
        new Set(queryText.split(/[^a-z0-9]+/).filter(w => w.length >= 2))
      );

      // Score & sort all active store products by visual/text match
      const scored = products
        .filter(p => p.is_active)
        .map(p => {
          const hay = `${p.name} ${p.description} ${p.unit}`.toLowerCase();
          let score = 0;
          for (const w of words) {
            if (p.name.toLowerCase().includes(w)) score += 3;
            else if (hay.includes(w)) score += 1;
          }
          if (rec.categoryId && p.category_id === rec.categoryId) score += 2;
          return { product: p, score };
        })
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 9)
        .map(item => item.product);

      setMatchedStoreProducts(scored);
      if (scored.length > 0) {
        showToast(
          `Recognized "${rec.name || 'product'}" — tap a matching item below to add to cart.`,
          'success'
        );
      } else {
        showToast(
          `Recognized "${rec.name || 'item'}" — no matching product in store yet. Switch to "Add / Catalog" to add it.`,
          'info'
        );
      }
    } finally {
      setIsMatchingPhoto(false);
      if (posPhotoInputRef.current) posPhotoInputRef.current.value = '';
    }
  };

  const handleManualBroadSearch = async () => {
    const q = name.trim() || result?.barcode || manualCode.trim();
    if (!q) {
      showToast('Enter a product name first.', 'info');
      return;
    }
    const token = await getAuthToken();
    if (!token) return;
    const found = await runBroadImageSearch(q, analyzedInfo?.searchTerms || [], token);
    if (found.length === 0) {
      showToast('No web matches found — upload a clear snapshot & remove background.', 'info');
    }
  };

  const handlePickWebImage = async (remoteUrl: string) => {
    const token = await getAuthToken();
    if (!token) return;
    setIsRemovingBg(true);
    try {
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
        setPendingSnapFile(null);
        showToast('Saved selected image as WebP to Supabase Storage!', 'success');
      } else {
        showToast(data.error || 'Could not fetch/convert that image.', 'error');
      }
    } finally {
      setIsRemovingBg(false);
    }
  };

  const handleRemoveBackground = async (provider: 'removebg' | 'photoroom') => {
    if (!pendingSnapFile) {
      productSnapInputRef.current?.click();
      return;
    }
    const token = await getAuthToken();
    if (!token) return;

    setIsRemovingBg(true);
    setBgRemoveError(null);
    setImageUrl('');
    try {
      const fd = new FormData();
      fd.append('file', pendingSnapFile);
      fd.append('barcode', result?.barcode || manualCode.trim() || 'product');
      fd.append('provider', provider);

      const res = await fetch('/api/images/remove-bg', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.removed) {
        const msg = data.error || 'Background removal failed.';
        setBgRemoveError(msg);
        showToast(msg, 'error');
      } else {
        setImageUrl(data.url);
        setWebImages([]);
        setPendingSnapFile(null);
        const kb = Math.round((data.bytes || 0) / 1024);
        showToast(`Background removed (${data.provider}, ${kb} KB WebP)!`, 'success');
      }
    } finally {
      setIsRemovingBg(false);
    }
  };

  const handleSaveToStore = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getAuthToken();
    if (!token) return;
    if (!name.trim() || !price || Number(price) <= 0) {
      showToast('Enter a valid product name and selling price (₹).', 'error');
      return;
    }

    setIsSaving(true);
    try {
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
        showToast(`Saved "${name}" (₹${price}) to store database!`, 'success');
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
          <span>Barcode Scanner &amp; Product Cataloger</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          Scan barcode or snap a product photo to add to cart, or catalog new products.
        </p>

        {/* 2-Mode Switcher: Scan to Cart (POS) vs Add / Catalog */}
        <div className="inline-flex p-1 rounded-full bg-[#F3EDE2] border border-[#E7E0D3] mt-3">
          <button
            type="button"
            onClick={() => setScanMode('cart')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
              scanMode === 'cart'
                ? 'bg-[#174D24] text-white shadow-sm'
                : 'text-slate-700 hover:text-[#174D24]'
            }`}
          >
            Scan to Cart (POS)
          </button>
          <button
            type="button"
            onClick={() => setScanMode('catalog')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
              scanMode === 'catalog'
                ? 'bg-[#174D24] text-white shadow-sm'
                : 'text-slate-700 hover:text-[#174D24]'
            }`}
          >
            Add / Catalog Product
          </button>
        </div>
      </div>

      {/* Scanner Box */}
      <div className="bg-white rounded-3xl border border-[#E7E0D3] shadow-sm p-4 sm:p-6 space-y-4">
        <input
          ref={barcodePhotoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleBarcodePhotoUpload}
          className="hidden"
        />

        {cameraError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{cameraError}</span>
          </div>
        )}

        <div className="relative rounded-2xl overflow-hidden bg-slate-950 min-h-[220px] flex flex-col items-center justify-center">
          <div id="barcode-reader" className="w-full" />
          {!isScanning && (
            <div className="p-6 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-[#174D24] text-[#FACC15] flex items-center justify-center mx-auto">
                <Camera className="w-7 h-7" />
              </div>
              <div className="text-sm font-bold text-white">Scan Product Barcode or QR</div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="px-5 py-2.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-md"
                >
                  <Camera className="w-4 h-4" />
                  <span>Start Live Camera</span>
                </button>
                <button
                  type="button"
                  disabled={isDecodingPhoto}
                  onClick={() => barcodePhotoInputRef.current?.click()}
                  className="px-5 py-2.5 bg-[#FACC15] hover:bg-yellow-300 text-[#174D24] rounded-full text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-md disabled:opacity-60"
                >
                  {isDecodingPhoto ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
                  <span>{isDecodingPhoto ? 'Reading...' : 'Scan Barcode Photo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openManualEntry()}
                  className="px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white rounded-full text-xs font-bold"
                >
                  + Add Without Barcode
                </button>
              </div>
            </div>
          )}
        </div>

        {isScanning && (
          <div className="flex flex-wrap justify-center gap-2">
            {cameras.length > 1 && (
              <button
                type="button"
                onClick={async () => startCamera((activeCameraIdx + 1) % cameras.length)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                <span>Switch Camera ({activeCameraIdx + 1}/{cameras.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await stopCamera();
                openManualEntry();
              }}
              className="px-4 py-2 bg-[#FACC15] text-[#174D24] rounded-full text-xs font-extrabold"
            >
              Enter Manually
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="px-4 py-2 bg-rose-600 text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5"
            >
              <CameraOff className="w-4 h-4" />
              <span>Stop</span>
            </button>
            {scanTimedOut && (
              <div className="w-full text-center text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2">
                Taking too long? Type the barcode below or click <strong>Enter Manually</strong>.
              </div>
            )}
          </div>
        )}

        {/* Manual Barcode Search */}
        <form
          onSubmit={e => {
            e.preventDefault();
            lookupBarcode(manualCode);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={manualCode}
              onChange={e => setManualCode(e.target.value)}
              placeholder="Enter barcode number (e.g. 8901719119279)"
              className="w-full h-11 pl-10 pr-3 rounded-full border border-[#E7E0D3] bg-[#FAF7F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
            />
          </div>
          <button
            type="submit"
            disabled={isLookingUp || !manualCode.trim()}
            className="px-5 h-11 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs sm:text-sm font-bold disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {isLookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Check</span>
          </button>
        </form>
      </div>

      {/* POS Visual Snapshot-to-Cart Card (when barcode doesn't work) */}
      {scanMode === 'cart' && (
        <div className="bg-white rounded-3xl border border-[#E7E0D3] shadow-sm p-4 sm:p-5 space-y-4">
          <input
            ref={posPhotoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePosPhotoMatch}
            className="hidden"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900">
                Barcode Not Working? Snap Product to Add to Cart
              </h2>
              <p className="text-xs text-slate-500">
                Take a photo of the product and select the matching store item sorted by relevance.
              </p>
            </div>
            <button
              type="button"
              disabled={isMatchingPhoto}
              onClick={() => posPhotoInputRef.current?.click()}
              className="px-5 py-2.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs font-bold inline-flex items-center gap-2 shadow-sm disabled:opacity-50 shrink-0"
            >
              {isMatchingPhoto ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
              <span>{isMatchingPhoto ? 'Identifying Product...' : 'Snap Product to Match'}</span>
            </button>
          </div>

          {matchedStoreProducts.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              {matchedStoreProducts.map(prod => (
                <div
                  key={prod.id}
                  className="bg-[#FAF7F0] rounded-2xl border border-[#E7E0D3] p-2.5 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-14 h-14 rounded-xl bg-white border border-[#E7E0D3] overflow-hidden shrink-0 flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={prod.image_url || '/images/blank-product.svg'}
                        alt={prod.name}
                        className="w-full h-full object-contain p-1"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 line-clamp-2">{prod.name}</div>
                      <div className="text-[11px] text-slate-500">{prod.unit}</div>
                      <div className="text-sm font-black text-[#174D24]">₹{prod.price.toFixed(0)}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      addToCart(prod, 1);
                      showToast(`Added "${prod.name}" to cart!`, 'success');
                    }}
                    className="w-full py-1.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs font-bold inline-flex items-center justify-center gap-1"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>Add to Cart</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STATE A: Already in Database */}
      {result && isExistingInStore && !isEditingExisting && (
        <div className="bg-white rounded-3xl border-2 border-[#174D24]/40 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-6 h-6 text-[#174D24]" />
              <div>
                <h2 className="text-base sm:text-lg font-black text-[#174D24]">
                  Already Available in Your Database
                </h2>
                <div className="text-xs text-slate-500">
                  Barcode: <span className="font-mono font-bold">{result.barcode}</span> • Stock: {stock}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={resetScanner}
              className="px-3.5 py-1.5 rounded-full bg-[#F3EDE2] text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Scan Next</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="w-32 h-32 rounded-2xl border border-[#E7E0D3] bg-[#FAF7F0] overflow-hidden flex items-center justify-center shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl || '/images/blank-product.svg'}
                alt={name}
                className="w-full h-full object-contain p-2"
              />
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2">
              <h3 className="text-lg font-black text-slate-900">{name}</h3>
              <div className="text-xs text-slate-500">{unit}</div>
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
                    className="px-5 py-2.5 bg-[#174D24] text-white rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>Add to Cart</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditingExisting(true)}
                  className="px-5 py-2.5 bg-[#F3EDE2] text-[#174D24] border border-[#E7E0D3] rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <Pencil className="w-4 h-4" />
                  <span>Edit Price / Details</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STATE B: Add / Edit Product Form (One-Way Workflow) */}
      {result && (!isExistingInStore || isEditingExisting) && (
        <form
          onSubmit={handleSaveToStore}
          className="bg-white rounded-3xl border border-[#E7E0D3] shadow-sm p-4 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-black text-slate-900">
                {isExistingInStore
                  ? 'Update Existing Store Product'
                  : result.found
                  ? 'Found on External API — Review & Add'
                  : 'Add New Product'}
              </h2>
              <div className="text-xs text-slate-500">
                Barcode: <span className="font-mono font-bold">{result.barcode}</span>
              </div>
            </div>
            {isExistingInStore && (
              <button
                type="button"
                onClick={() => setIsEditingExisting(false)}
                className="text-xs font-bold text-slate-500 underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* Photography Guidance Banner */}
          <div className="p-3 rounded-2xl bg-[#FAF7F0] border border-[#E7E0D3] text-xs text-slate-700 flex items-start gap-2">
            <Info className="w-4 h-4 text-[#174D24] shrink-0 mt-0.5" />
            <span>
              <strong>Snapshot Tip:</strong> Place the product upright on a <strong>plain surface</strong> under <strong>good lighting</strong> so analysis &amp; background removal produce a crisp e-commerce image.
            </span>
          </div>

          {/* Analyzed Info Box */}
          {analyzedInfo && (
            <div className="p-3 rounded-2xl bg-[#E8F0DC] border border-[#174D24]/25 text-xs space-y-1">
              <div className="font-bold text-[#174D24]">
                Analyzed: {analyzedInfo.name} • Category: {analyzedInfo.category}
              </div>
              {analyzedInfo.searchTerms.length > 0 && (
                <div className="text-[11px] text-slate-700">
                  Search terms used: {analyzedInfo.searchTerms.join(' • ')}
                </div>
              )}
            </div>
          )}

          {/* Broad 20-30 Image Picker Card (placed immediately in view) */}
          {webImages.length > 0 && (
            <div
              ref={webImagesRef}
              className="bg-[#FAF7F0] p-3.5 sm:p-4 rounded-2xl border-2 border-[#174D24]/30 space-y-3 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-[#174D24]">
                  Found {webImages.length} Product Images — Tap Any to Set Image:
                </span>
                {pendingSnapFile && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isRemovingBg}
                      onClick={() => handleRemoveBackground('removebg')}
                      className="px-3 py-1 bg-[#174D24] text-white rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Scissors className="w-3 h-3" />
                      <span>Erase BG (Remove.bg)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRemovingBg}
                      onClick={() => handleRemoveBackground('photoroom')}
                      className="px-3 py-1 bg-white border border-[#174D24]/30 text-[#174D24] rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Scissors className="w-3 h-3" />
                      <span>Cutout (Photoroom)</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 max-h-96 overflow-y-auto pr-1">
                {webImages.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handlePickWebImage(img.url)}
                    className="group relative aspect-square rounded-xl bg-white border border-[#E7E0D3] hover:border-[#174D24] hover:ring-2 hover:ring-[#174D24]/30 overflow-hidden p-1 shadow-xs transition-all"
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
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
            {/* Left: Image Preview + Snapshot + Background Removal */}
            <div className="sm:col-span-5 flex flex-col items-center gap-3">
              <input
                ref={productSnapInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleSnapshotUpload}
                className="hidden"
              />

              <div className="relative w-full aspect-square max-w-[220px] rounded-2xl border border-[#E7E0D3] bg-[#FAF7F0] overflow-hidden flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl || '/images/blank-product.svg'}
                  alt={name || 'Blank placeholder'}
                  className="w-full h-full object-contain p-2"
                />
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl('');
                      showToast('Image cleared — upload a clear snapshot or search web.', 'info');
                    }}
                    title="Clear / Reject image"
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-md"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2 w-full max-w-[240px]">
                <button
                  type="button"
                  disabled={isAnalyzingSnap || isSearchingImages}
                  onClick={() => productSnapInputRef.current?.click()}
                  className="w-full py-2.5 px-3 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isAnalyzingSnap || isSearchingImages ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                  <span>
                    {isAnalyzingSnap
                      ? 'Analyzing Snapshot...'
                      : isSearchingImages
                      ? 'Searching 20+ Images...'
                      : 'Snap / Upload Snapshot'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSearchingImages}
                  onClick={handleManualBroadSearch}
                  className="w-full py-2 px-3 bg-[#F3EDE2] hover:bg-[#E8F0DC] text-[#174D24] border border-[#E7E0D3] rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Search 20+ Web Images</span>
                </button>

                <button
                  type="button"
                  disabled={isRemovingBg}
                  onClick={() => handleRemoveBackground('removebg')}
                  className="w-full py-2 px-3 bg-white hover:bg-[#E8F0DC] text-[#174D24] border border-[#174D24]/40 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isRemovingBg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5" />}
                  <span>
                    {pendingSnapFile ? 'Erase Background (Remove.bg)' : 'Snap & Erase BG (Remove.bg)'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isRemovingBg}
                  onClick={() => handleRemoveBackground('photoroom')}
                  className="w-full py-2 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isRemovingBg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5" />}
                  <span>
                    {pendingSnapFile ? 'Create Cutout (Photoroom)' : 'Snap & Cutout (Photoroom)'}
                  </span>
                </button>
              </div>

              {bgRemoveError && (
                <div className="w-full bg-rose-50 border border-rose-200 rounded-2xl p-3 text-center space-y-1">
                  <div className="text-[11px] font-bold text-rose-800">Background Removal Error</div>
                  <div className="text-[10px] text-rose-700">{bgRemoveError}</div>
                </div>
              )}
            </div>

            {/* Right: Form Fields */}
            <div className="sm:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Product Name *</label>
                <input
                  ref={nameInputRef}
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Colgate Strong Teeth 150g"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0D3] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Selling Price (₹) *</label>
                <input
                  ref={priceInputRef}
                  type="number"
                  step="0.01"
                  required
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  placeholder="e.g. 95"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0D3] text-sm focus:outline-none focus:ring-2 focus:ring-[#174D24]"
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
                <label className="block text-xs font-bold text-slate-700 mb-1">Pack Size / Unit</label>
                <input
                  type="text"
                  value={unit}
                  onChange={e => setUnit(e.target.value)}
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
                  placeholder="Blank default if empty"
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
              <span>{isExistingInStore ? 'Update Product in Store' : 'Add Product to Store Database'}</span>
            </button>
          </div>
        </form>
      )}

      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </div>
  );
}
