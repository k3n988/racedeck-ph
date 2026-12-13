'use client';

import { Check, ChevronDown, Pipette, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const palette = [
  ['#000000', '#434343', '#666666', '#999999', '#B7B7B7', '#CCCCCC', '#D9D9D9', '#E7E7E7', '#F3F3F3', '#FFFFFF'],
  ['#980000', '#E60000', '#F4511E', '#FF9900', '#F4C20D', '#7CB342', '#00A68C', '#2196F3', '#4A56E2', '#A142B8'],
  ['#F4CCCC', '#F8C8C8', '#FCE1CC', '#FFF2CC', '#FBEEC4', '#D9EAD3', '#CDEFE9', '#CFE2F3', '#D9D2E9', '#EAD1DC'],
  ['#EA9999', '#F4A8A8', '#F9CB9C', '#FFE599', '#F6DD86', '#B6D7A8', '#A2D9CE', '#9FC5E8', '#B4A7D6', '#D5A6BD'],
  ['#E06666', '#EE7979', '#F6B26B', '#FFD966', '#E7C85A', '#93C47D', '#76C7B7', '#6FA8DC', '#8E7CC3', '#C27BA0'],
  ['#CC0000', '#DB4437', '#E69138', '#F1C232', '#B7A800', '#6AA84F', '#3DAD9B', '#3D85C6', '#674EA7', '#A64D79'],
  ['#A61C00', '#B52B27', '#B45F06', '#BF9000', '#857200', '#38761D', '#137C72', '#0B5394', '#351C75', '#741B47'],
  ['#5B0F00', '#780000', '#783F04', '#7F6000', '#4F5B12', '#274E13', '#0C5148', '#073763', '#20124D', '#4C1130'],
];

type EyeDropperInstance = { open: () => Promise<{ sRGBHex: string }> };
type EyeDropperWindow = Window & { EyeDropper?: new () => EyeDropperInstance };
const isDarkColor = (hex: string) => {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return red * 0.299 + green * 0.587 + blue * 0.114 < 145;
};

export function CertificateTextColorPicker({ color, disabled, onChange }: { color: string; disabled: boolean; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false);
  const [screenPickerAvailable, setScreenPickerAvailable] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setScreenPickerAvailable(Boolean((window as EyeDropperWindow).EyeDropper));
  }, []);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const applyColor = (value: string) => {
    onChange(value.toUpperCase());
    setOpen(false);
    triggerRef.current?.focus();
  };

  const pickFromScreen = async () => {
    const EyeDropper = (window as EyeDropperWindow).EyeDropper;
    if (!EyeDropper) return;
    try {
      const result = await new EyeDropper().open();
      applyColor(result.sRGBHex);
    } catch {
      // The browser rejects when the organizer cancels screen picking.
    }
  };

  return <div ref={rootRef} className="relative flex-none">
    <button ref={triggerRef} type="button" disabled={disabled} aria-label="Text color" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((current) => !current)} className="inline-flex h-8 items-center gap-0.5 rounded-md px-1 text-[#0f2348] transition hover:bg-[#e8eef7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-40">
      <span className="border-b-[3px] px-1 text-sm font-bold leading-5" style={{ borderBottomColor: color }}>A</span><ChevronDown size={12} aria-hidden="true" />
    </button>
    {open && <div role="dialog" aria-label="Text color palette" className="absolute right-0 top-full z-[300] mt-2 w-[222px] rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
      <div role="group" aria-label="Preset text colors" className="grid grid-cols-10 gap-0.5">
        {palette.flat().map((swatch) => <button key={swatch} type="button" aria-label={`Set text color ${swatch}`} aria-pressed={color.toUpperCase() === swatch} onClick={() => applyColor(swatch)} className="grid h-[18px] w-[18px] place-items-center rounded-full border border-slate-200 transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-1" style={{ backgroundColor: swatch }}>
          {color.toUpperCase() === swatch && <Check size={12} strokeWidth={3} aria-hidden="true" className={isDarkColor(swatch) ? 'text-white' : 'text-slate-900'} />}
        </button>)}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Custom</span>
        <div className="flex items-center gap-1">
          <label title="Choose custom text color" className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-md text-slate-600 hover:bg-slate-100 focus-within:ring-2 focus-within:ring-orange-500"><Plus size={15} aria-hidden="true" /><input type="color" aria-label="Custom text color" value={color} onChange={(event) => onChange(event.target.value.toUpperCase())} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
          {screenPickerAvailable && <button type="button" title="Pick a color from the screen" aria-label="Pick a color from the screen" onClick={() => void pickFromScreen()} className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"><Pipette size={15} aria-hidden="true" /></button>}
        </div>
      </div>
    </div>}
  </div>;
}
