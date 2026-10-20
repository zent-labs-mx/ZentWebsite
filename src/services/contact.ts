const whatsappNumber = import.meta.env.VITE_WHATSAPP_NUMBER?.replace(/\D/g, '')

export const hasDirectWhatsAppNumber = Boolean(whatsappNumber)

export function getWhatsAppLink(message: string): string | undefined {
  const encodedMessage = encodeURIComponent(message)
  // Without a configured business number, WhatsApp opens its contact picker with
  // the prepared message. This keeps the action real while avoiding a fake destination.
  return whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodedMessage}`
    : `https://wa.me/?text=${encodedMessage}`
}
