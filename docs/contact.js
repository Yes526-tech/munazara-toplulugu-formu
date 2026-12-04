const contactForm = document.querySelector("#contact-form");
if (contactForm) {
  const button = document.querySelector("#contact-submit");
  const status = document.querySelector("#contact-status");
  contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!contactForm.reportValidity()) return;
    button.disabled = true;
    button.querySelector("span").textContent = "Gönderiliyor…";
    status.textContent = "";
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(contactForm).entries())),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Mesaj gönderilemedi.");
      contactForm.reset();
      status.textContent = "Mesajınız iletildi. En kısa sürede yanıtlayacağız.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
      button.querySelector("span").textContent = "Mesajı gönder";
    }
  });
}
