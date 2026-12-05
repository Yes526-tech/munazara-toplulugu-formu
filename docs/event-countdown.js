(() => {
  const timer = document.querySelector("[data-countdown]");
  if (!timer) return;

  const target = new Date(timer.dataset.countdown).getTime();
  const eventEnd = new Date("2026-12-14T00:00:00+03:00").getTime();
  const fields = {
    days: timer.querySelector("[data-countdown-days]"),
    hours: timer.querySelector("[data-countdown-hours]"),
    minutes: timer.querySelector("[data-countdown-minutes]"),
    seconds: timer.querySelector("[data-countdown-seconds]"),
  };

  const update = () => {
    const now = Date.now();
    if (now >= eventEnd) {
      timer.innerHTML = '<p class="countdown-message">Turnuva tamamlandı.</p>';
      return;
    }
    if (now >= target) {
      timer.innerHTML = '<p class="countdown-message">Turnuva başladı.</p>';
      return;
    }

    let remaining = Math.floor((target - now) / 1000);
    const days = Math.floor(remaining / 86400);
    remaining %= 86400;
    const hours = Math.floor(remaining / 3600);
    remaining %= 3600;
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    fields.days.textContent = String(days).padStart(2, "0");
    fields.hours.textContent = String(hours).padStart(2, "0");
    fields.minutes.textContent = String(minutes).padStart(2, "0");
    fields.seconds.textContent = String(seconds).padStart(2, "0");
  };

  update();
  window.setInterval(update, 1000);
})();
