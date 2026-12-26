export function formatCardNumber(value) {
  const digits = String(value ?? "").replace(/\D/g, "").slice(0, 19);
  return digits.match(/.{1,4}/g)?.join(" ") || "";
}

export function formatCardNumberInput(input) {
  const caret = input.selectionStart ?? input.value.length;
  const digitCountBeforeCaret = input.value.slice(0, caret).replace(/\D/g, "").length;
  const formatted = formatCardNumber(input.value);
  input.value = formatted;

  let nextCaret = 0;
  let digits = 0;
  while (nextCaret < formatted.length && digits < digitCountBeforeCaret) {
    if (/\d/.test(formatted[nextCaret])) digits += 1;
    nextCaret += 1;
  }
  if (digitCountBeforeCaret > 0 && digitCountBeforeCaret % 4 === 0 &&
      digitCountBeforeCaret < formatted.replace(/\D/g, "").length) {
    nextCaret += 1;
  }
  input.setSelectionRange(nextCaret, nextCaret);
}
