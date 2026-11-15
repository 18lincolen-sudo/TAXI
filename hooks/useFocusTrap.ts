import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps keyboard focus inside a dialog while it is open.
 *
 * The container is looked up on every key press, so the trap also works when
 * the dialog first renders a loading state and its real content mounts later.
 * `onEscape` (optional) is called when the user presses Escape. Focus returns
 * to the element that had it before the dialog opened.
 */
export const useFocusTrap = (isOpen: boolean, onEscape?: () => void) => {
    const ref = useRef<HTMLDivElement>(null);
    const onEscapeRef = useRef(onEscape);
    onEscapeRef.current = onEscape;

    useEffect(() => {
        if (!isOpen) return;

        const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

        const getFocusable = (): HTMLElement[] => {
            const element = ref.current;
            if (!element) return [];
            return Array.from(element.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
                .filter(node => node.offsetParent !== null || node === document.activeElement);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (onEscapeRef.current) {
                    event.stopPropagation();
                    onEscapeRef.current();
                }
                return;
            }
            if (event.key !== 'Tab') return;

            const focusable = getFocusable();
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;
            const container = ref.current;

            if (container && active instanceof Node && !container.contains(active)) {
                event.preventDefault();
                first.focus();
                return;
            }
            if (event.shiftKey && active === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        const container = ref.current;
        if (container && !(document.activeElement instanceof Node && container.contains(document.activeElement))) {
            getFocusable()[0]?.focus();
        }

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            if (previouslyFocused && document.contains(previouslyFocused)) {
                previouslyFocused.focus();
            }
        };
    }, [isOpen]);

    return ref;
};
