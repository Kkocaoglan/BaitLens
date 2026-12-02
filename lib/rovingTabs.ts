// lib/rovingTabs.ts
// role="tablist" için ok tuşu gezinmesi (roving tabindex): ArrowLeft/ArrowRight
// ile önceki/sonraki sekmeye odaklan ve seç; Home/End ile ilk/son sekmeye git.
// Odaklanılan sekme aria-selected ile eşleşir (selection follows focus).
export function handleTablistArrowKeys(
  event: {
    key: string;
    preventDefault: () => void;
  },
  tabIds: readonly string[],
  currentId: string,
  onActivate: (id: string) => void
): void {
  const index = tabIds.indexOf(currentId);
  if (index === -1) return;

  let next: number;
  switch (event.key) {
    case 'ArrowRight':
      next = (index + 1) % tabIds.length;
      break;
    case 'ArrowLeft':
      next = (index - 1 + tabIds.length) % tabIds.length;
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = tabIds.length - 1;
      break;
    default:
      return;
  }

  event.preventDefault();
  const nextId = tabIds[next];
  if (!nextId) return;
  document.getElementById(nextId)?.focus();
  onActivate(nextId);
}
