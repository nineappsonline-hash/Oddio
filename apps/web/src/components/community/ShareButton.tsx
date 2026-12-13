'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  Check,
  Copy,
  Facebook,
  Instagram,
  MessageCircle,
  Send,
  Video,
  Share2,
  X,
} from 'lucide-react';
import { useToast } from '@/components/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { canonicalOddioShareUrl } from '@/lib/share-url';
import type { CatalogTrack } from '@/lib/data/queries';
import { StoryClipComposer } from '@/components/community/StoryClipComposer';

export function ShareButton({
  title,
  label = 'Share',
  url,
  storyTrack,
  iconOnly = false,
}: {
  title: string;
  label?: string;
  url?: string;
  storyTrack?: CatalogTrack;
  iconOnly?: boolean;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Prefer a content-specific address over the current page, especially
  // when the full-screen player is open on an unrelated route.
  const shareUrl = () => canonicalOddioShareUrl(url, window.location.href);

  useEffect(() => {
    if (open) {
      root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }
  }, [open]);

  function handleMenuKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    );
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (index + 1 + items.length) % items.length
            : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        root.current?.querySelector('button')?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  async function copyLink() {
    const target = shareUrl();
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      toast('Link copied to clipboard', 'success');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast(target, 'info');
    }
  }

  function openShare(target: 'facebook' | 'x' | 'whatsapp' | 'telegram') {
    const link = encodeURIComponent(shareUrl());
    const destination =
      target === 'telegram'
        ? `https://t.me/share/url?url=${link}&text=${encodeURIComponent(title)}`
        : target === 'facebook'
          ? `https://www.facebook.com/sharer/sharer.php?u=${link}`
          : target === 'whatsapp'
            ? `https://api.whatsapp.com/send?text=${encodeURIComponent(`🎧 ${title}\n\n${shareUrl()}`)}`
            : `https://twitter.com/intent/tweet?url=${link}&text=${encodeURIComponent(title)}`;
    window.open(destination, '_blank', 'noopener,noreferrer');
    setOpen(false);
  }

  async function instagram() {
    // Instagram does not have a public link-share intent URL. Open DMs and
    // pre-copy the song's canonical URL; never pretend a DM was auto-sent.
    const destination = 'https://www.instagram.com/direct/inbox/';
    const opened = window.open(destination, '_blank', 'noopener,noreferrer');
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
      toast(
        opened
          ? 'Instagram Direct opened. Paste the copied track link into a message.'
          : 'Link copied. Open Instagram Direct to paste it into a message.',
        'success',
      );
    } catch {
      toast('Copy the link below, then paste it into Instagram Direct.', 'info');
    }
    setOpen(false);
  }

  return (
    <div ref={root} className="relative inline-flex">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={
          iconOnly ? 'h-10 w-10 !min-w-0 !p-0 justify-center rounded-full' : undefined
        }
        aria-label={label}
        title={label}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Share2 className="h-4 w-4" />
        {!iconOnly ? label : null}
      </Button>
      {open ? (
        <div
          role="menu"
          aria-label="Share options"
          onKeyDown={handleMenuKeys}
          className="absolute bottom-full end-0 z-[100] mb-3 w-[min(340px,calc(100vw-24px))] overflow-y-auto max-h-[min(70dvh,520px)] rounded-[24px] border border-[#41415d] bg-[linear-gradient(150deg,#30304e,#101b20_62%,#15151f)] p-4 text-sm text-white shadow-[0_25px_80px_rgba(0,0,0,0.7)] backdrop-blur-xl"
        >
          <div className="mb-4 flex items-start justify-between gap-2 border-b border-white/10 pb-3">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold tracking-[.19em] text-[#d0fa52]">
                SPREAD THE SOUND
              </div>
              <h3 className="mt-1 text-lg font-black tracking-tight text-white">
                Share this track<span className="text-[#d0fa52]">.</span>
              </h3>
              <p dir="auto" className="mt-1 truncate text-xs text-[#a5a5bb]">
                {title}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close share menu"
              onClick={() => setOpen(false)}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 hover:bg-white/15"
            >
              <X size={16} />
            </button>
          </div>
          {storyTrack ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setStoryOpen(true);
              }}
              className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-[#41415d] bg-[linear-gradient(120deg,#343353,#25253b)] p-3 text-start hover:border-[#d0fa52]"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#343353] text-[#d0fa52]">
                <Video size={23} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-sm">Create Video</strong>
                <small className="mt-1 block text-[11px] text-[#c5c3df]">
                  Stories · audio · synced lyrics
                </small>
              </span>
              <span className="text-xl text-[#d0fa52]">→</span>
            </button>
          ) : null}
          <p className="mb-3 text-[10px] font-extrabold tracking-[.17em] text-[#a5a5bb]">
            SHARE VIA
          </p>
          <div className="mb-4 grid grid-cols-5 gap-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => openShare('whatsapp')}
              className="flex min-w-0 flex-col items-center gap-2 text-[10px] hover:text-[#a1eec1]"
            >
              <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-white/10 bg-[#1d3d34] text-[#77dda2]">
                <MessageCircle size={21} />
              </span>
              WhatsApp
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={instagram}
              className="flex min-w-0 flex-col items-center gap-2 text-[10px] hover:text-[#efb3d5]"
            >
              <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-white/10 bg-[linear-gradient(140deg,#633b55,#353b62)] text-[#f7add5]">
                <Instagram size={21} />
              </span>
              Instagram
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openShare('facebook')}
              className="flex min-w-0 flex-col items-center gap-2 text-[10px] hover:text-[#9dc3ff]"
            >
              <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-white/10 bg-[#203c5b] text-[#91baff]">
                <Facebook size={21} />
              </span>
              Facebook
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openShare('telegram')}
              className="flex min-w-0 flex-col items-center gap-2 text-[10px] hover:text-[#a7d7ec]"
            >
              <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-white/10 bg-[#1b3a4b] text-[#93d3ed]">
                <Send size={20} />
              </span>
              Telegram
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openShare('x')}
              className="flex min-w-0 flex-col items-center gap-2 text-[10px] hover:text-white"
            >
              <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-white/10 bg-[#29343b] text-white">
                <X size={21} />
              </span>
              X
            </button>
          </div>
          <p className="mb-2 text-[10px] font-extrabold tracking-[.17em] text-[#a5a5bb]">
            OR COPY LINK
          </p>
          <button
            type="button"
            role="menuitem"
            onClick={copyLink}
            className="flex w-full items-center gap-2 rounded-xl border border-[#41415d] bg-[#15151f] px-3 py-2.5 text-start text-xs hover:bg-[#343353]"
          >
            <span className="min-w-0 flex-1 truncate text-[#c5c3df]">
              oddio.online · {title}
            </span>
            <span className="flex shrink-0 items-center gap-1 rounded-lg bg-[#343353] px-2.5 py-2 font-bold text-white">
              {copied ? <Check size={15} /> : <Copy size={15} />}{' '}
              {copied ? 'Copied' : 'Copy'}
            </span>
          </button>
        </div>
      ) : null}
      {storyOpen && storyTrack ? (
        <StoryClipComposer track={storyTrack} onClose={() => setStoryOpen(false)} />
      ) : null}
    </div>
  );
}
