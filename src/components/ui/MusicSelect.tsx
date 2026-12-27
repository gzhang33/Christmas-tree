import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Music } from 'lucide-react';
import { AudioOption } from '../../config/audio';

interface MusicSelectProps {
    options: readonly AudioOption[];
    value: string;
    onChange: (value: string) => void;
}

export const MusicSelect: React.FC<MusicSelectProps> = ({ options, value, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(-1);
    const containerRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLUListElement>(null);

    const selectedOption = options.find(opt => opt.id === value);
    const selectedIndex = options.findIndex(opt => opt.id === value);

    useEffect(() => {
        if (isOpen) setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
    }, [isOpen, selectedIndex]);

    useEffect(() => {
        if (!isOpen) return;
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
        };
        const handleEscapeKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleEscapeKey);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEscapeKey);
        };
    }, [isOpen]);

    return (
        <div className="relative w-full" ref={containerRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 cursor-pointer transition-all duration-200 bg-[#07111F]/75 rounded-xl border ${
                    isOpen ? 'border-[#F5C451]/60 ring-2 ring-[#F5C451]/15' : 'border-white/12 hover:border-[#F5C451]/40'
                }`}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
            >
                <div className="flex items-center gap-2.5 overflow-hidden">
                    <Music size={14} className="text-[#F5C451] shrink-0" />
                    <span className="text-[#FFF3D6]/90 text-sm truncate">{selectedOption?.name || '选择音乐'}</span>
                </div>
                <ChevronDown size={15} className={`text-[#F5C451]/70 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
                <div className="absolute left-0 right-0 bottom-[calc(100%+8px)] z-50 bg-[#0D1B2E]/98 backdrop-blur-xl border border-[#F5C451]/25 rounded-xl shadow-[0_12px_36px_rgba(0,0,0,0.55)] overflow-hidden">
                    <ul
                        ref={listRef}
                        className="py-1 max-h-[210px] overflow-y-auto custom-scrollbar"
                        role="listbox"
                        tabIndex={0}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') { e.preventDefault(); setHighlightedIndex(p => Math.min(options.length - 1, p + 1)); }
                            else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlightedIndex(p => Math.max(0, p - 1)); }
                            else if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                if (highlightedIndex >= 0 && highlightedIndex < options.length) {
                                    onChange(options[highlightedIndex].id);
                                    setIsOpen(false);
                                }
                            }
                        }}
                    >
                        {options.map((option, index) => {
                            const isSelected = option.id === value;
                            const isHighlighted = index === highlightedIndex;
                            return (
                                <li
                                    key={option.id}
                                    onClick={() => { onChange(option.id); setIsOpen(false); }}
                                    onMouseEnter={() => setHighlightedIndex(index)}
                                    role="option"
                                    aria-selected={isSelected}
                                    className={`relative px-3.5 py-2.5 flex items-center justify-between cursor-pointer text-xs border-l-2 transition-colors ${
                                        isSelected
                                            ? 'bg-[#F5C451]/15 text-[#FFE39A] border-[#F5C451]'
                                            : isHighlighted
                                                ? 'bg-white/5 text-[#FFE39A] border-transparent'
                                                : 'text-white/75 border-transparent'
                                    }`}
                                >
                                    <span className="truncate pr-3">{option.name}</span>
                                    {isSelected && <Check size={13} className="text-[#F5C451] shrink-0" />}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default MusicSelect;
