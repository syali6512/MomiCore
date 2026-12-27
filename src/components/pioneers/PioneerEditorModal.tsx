import React, { useEffect, useRef, useState } from 'react';
import { PioneerRecord } from '../../types/pioneers';
import {
  PioneerPayload,
  uploadPioneerPortraitRaw,
} from '../../services/pioneersService';
import { sanitizeMediaSrc } from '../../utils/safeUrl';
import { AlertCircle, Loader2, UploadCloud, X } from 'lucide-react';

interface PioneerEditorModalProps {
  isOpen: boolean;
  editing: PioneerRecord | null;
  onClose: () => void;
  onSave: (payload: PioneerPayload, editingId?: string) => Promise<void>;
}

export const PioneerEditorModal: React.FC<PioneerEditorModalProps> = ({
  isOpen,
  editing,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [joinedAt, setJoinedAt] = useState('');
  const [role, setRole] = useState('');
  const [handle, setHandle] = useState('');
  const [note, setNote] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSelectedFile(null);
    setLocalPreview(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    if (editing) {
      setName(editing.name || '');
      setJoinedAt(editing.joinedAt || new Date().toISOString().slice(0, 10));
      setRole(editing.role || '');
      setHandle(editing.handle || '');
      setNote(editing.note || '');
      setImageUrl(editing.imageUrl || '');
    } else {
      setName('');
      setJoinedAt(new Date().toISOString().slice(0, 10));
      setRole('');
      setHandle('');
      setNote('');
      setImageUrl('');
    }
  }, [isOpen, editing]);

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  if (!isOpen) return null;

  const activePreview = localPreview || (imageUrl ? sanitizeMediaSrc(imageUrl, '') : '');

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
      setError('Please select a JPG, PNG, WEBP, or GIF image file.');
      return;
    }
    setError('');
    if (localPreview) URL.revokeObjectURL(localPreview);
    setSelectedFile(file);
    setLocalPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Please enter the pioneer's exact name.");
      return;
    }
    if (!selectedFile && !imageUrl.trim()) {
      setError('Please upload their original portrait photo or paste an image URL.');
      return;
    }

    setSubmitting(true);
    try {
      let finalImageUrl = imageUrl.trim();
      if (selectedFile) {
        finalImageUrl = await uploadPioneerPortraitRaw(selectedFile);
      }
      await onSave(
        {
          name: cleanName,
          imageUrl: finalImageUrl,
          joinedAt: joinedAt.trim() || new Date().toISOString().slice(0, 10),
          role: role.trim() || undefined,
          handle: handle.trim() || undefined,
          note: note.trim() || undefined,
        },
        editing?.id
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save pioneer right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#010705]/82 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Edit Pioneer' : 'Add Pioneer'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[#D4AF5A]/35 bg-[linear-gradient(160deg,#08281D_0%,#03140E_60%,#020B08_100%)] text-[#FBF2DA] shadow-[0_30px_90px_-15px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#D4AF5A]/20 flex items-center justify-between gap-3">
          <div>
            <p className="font-label text-[10px] uppercase tracking-[0.2em] text-[#D4AF5A]">
              Constellation Archive
            </p>
            <h2 className="font-display text-xl font-bold text-[#FBF2DA]">
              {editing ? 'Edit Pioneer' : 'Add Pioneer'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full border border-[#D4AF5A]/30 bg-black/30 hover:bg-[#D4AF5A]/15 text-[#E8C56E] flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={e => void handleSubmit(e)} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-400/35 text-rose-100 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Untouched Portrait Upload */}
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="group relative w-28 h-28 rounded-full border-2 border-[#D4AF5A]/60 bg-[#041C14] overflow-hidden shadow-[0_0_32px_rgba(212,175,90,0.22)] flex items-center justify-center transition hover:border-[#F2D37A]"
            >
              {activePreview ? (
                <img
                  src={activePreview}
                  alt="Pioneer portrait preview"
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="flex flex-col items-center gap-1 text-[#D4AF5A]/80 px-2 text-center">
                  <UploadCloud className="w-6 h-6" />
                  <span className="font-label text-[9px] uppercase tracking-wider">
                    Portrait
                  </span>
                </div>
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handlePickFile}
              className="hidden"
            />
            <p className="text-[11px] text-[#A8C6B9] text-center">
              Original image is uploaded untouched — zero filters or compression.
            </p>
          </div>

          <div className="space-y-1">
            <label className="block font-label text-[10px] uppercase tracking-[0.16em] text-[#D4AF5A]">
              Exact Name
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={80}
              required
              placeholder="Pioneer's full name"
              className="w-full h-11 px-3.5 rounded-xl bg-[#02120C] border border-[#24614B]/70 focus:border-[#D4AF5A] focus:outline-none text-sm text-[#FBF2DA] placeholder:text-[#6B8E80]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block font-label text-[10px] uppercase tracking-[0.16em] text-[#D4AF5A]">
                Joined Date
              </label>
              <input
                type="date"
                value={joinedAt}
                onChange={e => setJoinedAt(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#02120C] border border-[#24614B]/70 focus:border-[#D4AF5A] focus:outline-none text-xs text-[#FBF2DA]"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-label text-[10px] uppercase tracking-[0.16em] text-[#D4AF5A]">
                Title (Optional)
              </label>
              <input
                type="text"
                value={role}
                onChange={e => setRole(e.target.value)}
                maxLength={60}
                placeholder="Founding Voice"
                className="w-full h-11 px-3 rounded-xl bg-[#02120C] border border-[#24614B]/70 focus:border-[#D4AF5A] focus:outline-none text-xs text-[#FBF2DA] placeholder:text-[#6B8E80]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block font-label text-[10px] uppercase tracking-[0.16em] text-[#D4AF5A]">
              Handle (Optional)
            </label>
            <input
              type="text"
              value={handle}
              onChange={e => setHandle(e.target.value)}
              maxLength={50}
              placeholder="@handle"
              className="w-full h-11 px-3.5 rounded-xl bg-[#02120C] border border-[#24614B]/70 focus:border-[#D4AF5A] focus:outline-none text-sm text-[#FBF2DA] placeholder:text-[#6B8E80]"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-label text-[10px] uppercase tracking-[0.16em] text-[#D4AF5A]">
              Joining Details (Optional)
            </label>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              maxLength={320}
              rows={3}
              placeholder="A brief note on when or how they joined MomiCore..."
              className="w-full p-3.5 rounded-xl bg-[#02120C] border border-[#24614B]/70 focus:border-[#D4AF5A] focus:outline-none text-xs text-[#FBF2DA] placeholder:text-[#6B8E80] resize-none"
            />
          </div>

          {!selectedFile && (
            <div className="space-y-1">
              <label className="block font-label text-[10px] uppercase tracking-[0.16em] text-[#84A899]">
                Or Direct Portrait URL
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={e => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-10 px-3 rounded-xl bg-[#02120C] border border-[#1B4B39] focus:border-[#D4AF5A] focus:outline-none text-xs text-[#FBF2DA] placeholder:text-[#57796B]"
              />
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl border border-[#2A6851]/60 text-xs font-semibold text-[#C6DCD2] hover:bg-white/5 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 rounded-xl bg-gradient-to-b from-[#F4D279] to-[#BE9029] text-[#1A1200] shadow-[0_3px_0_#765610] active:translate-y-[2px] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60 transition"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editing ? 'Save Changes' : 'Add to Constellation'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
