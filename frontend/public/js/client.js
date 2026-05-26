const fileInput = document.getElementById("payrollFile");
const overlay = document.getElementById("theaterOverlay");
const adVideo = document.getElementById("adVideo");
const adClientName = document.getElementById("adClientName");
const fallbackAd = document.getElementById("fallbackAd");
const countdownText = document.getElementById("countdownText");
const adTransition = document.getElementById("adTransition");
const progressBar = document.getElementById("progressBar");
const resultsWorkspace = document.getElementById("resultsWorkspace");
const resultsCompany = document.getElementById("resultsCompany");
const resultsBody = document.getElementById("resultsBody");
const pageSize = document.getElementById("pageSize");
const prevPage = document.getElementById("prevPage");
const nextPage = document.getElementById("nextPage");
const pageStatus = document.getElementById("pageStatus");
const sponsorCards = document.querySelectorAll("[data-sponsor-card]");
const paymentMethod = document.getElementById("paymentMethod");
const templateDownloadLink = document.getElementById("templateDownloadLink");

let impressionTracked = false;
let completionTracked = false;
let currentPayrollId = document.body.dataset.payrollId || null;
let currentPage = 1;
let currentTotalPages = 1;
let sponsorTimer = null;
let activeSponsors = [];
let activeSponsorIndex = 0;

function updateTemplateDownloadLink() {
  if (!templateDownloadLink) return;

  const method = paymentMethod?.value || "Bank Transfer";
  templateDownloadLink.href = `/payroll/template?paymentMethod=${encodeURIComponent(method)}`;
}

async function postTracking(type, campaignId) {
  if (!campaignId) return;

  try {
    await fetch(`/api/ads/track/${type}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId })
    });
  } catch (error) {
    console.warn("Ad tracking failed", error);
  }
}

function money(value) {
  return `ZMW ${Number(value || 0).toLocaleString("en-ZM", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function youtubeEmbedUrl(url) {
  if (!url) return "";

  try {
    const parsed = new URL(url);
    let videoId = "";

    if (parsed.hostname.includes("youtu.be")) {
      videoId = parsed.pathname.replace("/", "");
    } else if (parsed.hostname.includes("youtube.com")) {
      if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.split("/")[2] || "";
      } else if (parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.split("/")[2] || "";
      } else {
        videoId = parsed.searchParams.get("v") || "";
      }
    }

    if (!videoId) return "";

    return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=0&controls=0&rel=0&modestbranding=1&playsinline=1&loop=1&enablejsapi=1&playlist=${videoId}`;
  } catch (_error) {
    return "";
  }
}

function setSponsorVolume(card, volume) {
  const safeVolume = Math.max(0, Math.min(1, volume));
  const video = card.querySelector(".sponsor-media video");
  const iframe = card.querySelector(".sponsor-media iframe");

  if (video) {
    video.volume = safeVolume;
  }

  if (iframe?.contentWindow) {
    iframe.contentWindow.postMessage(
      JSON.stringify({
        event: "command",
        func: "setVolume",
        args: [Math.round(safeVolume * 100)]
      }),
      "*"
    );
  }
}

function showAdTransition(message = "Next sponsor message") {
  if (!adTransition) return;

  adTransition.querySelector("span").textContent = message;
  adTransition.classList.add("is-active");

  window.setTimeout(() => {
    adTransition.classList.remove("is-active");
  }, 1200);
}

function setEndingFade(enabled) {
  sponsorCards.forEach((card) => card.classList.toggle("is-ending", enabled && card.classList.contains("is-active")));
}

function clearSponsorMedia(card) {
  const media = card.querySelector(".sponsor-media");

  if (media) {
    media.innerHTML = "";
  }

  card.classList.remove("has-video");
}

function sponsorMediaContainer(card) {
  let media = card.querySelector(".sponsor-media");
  if (!media) {
    media = document.createElement("div");
    media.className = "sponsor-media";
    card.prepend(media);
  }

  return media;
}

function renderSponsorMedia(card, sponsor) {
  const media = sponsorMediaContainer(card);

  media.innerHTML = "";
  card.classList.toggle("has-video", Boolean(sponsor?.videoUrl && sponsor.mediaType === "video"));

  if (!sponsor?.videoUrl || sponsor.mediaType !== "video") return;

  const embedUrl = youtubeEmbedUrl(sponsor.videoUrl);

  if (embedUrl) {
    const iframe = document.createElement("iframe");
    iframe.src = embedUrl;
    iframe.title = sponsor.title || sponsor.clientName || "Sponsor video";
    iframe.allow = "autoplay; encrypted-media; picture-in-picture";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.setAttribute("allowfullscreen", "");
    media.appendChild(iframe);
    return;
  }

  const video = document.createElement("video");
  video.src = sponsor.videoUrl;
  video.muted = false;
  video.volume = 1;
  video.loop = true;
  video.autoplay = true;
  video.playsInline = true;
  video.controls = false;
  video.setAttribute("playsinline", "");
  media.appendChild(video);
  video.play().catch(() => {});
}

function showProcessingShell() {
  overlay.classList.add("is-active");
  overlay.setAttribute("aria-hidden", "false");
  adClientName.textContent = "We are processing your payroll";
  fallbackAd.hidden = false;
  adVideo.hidden = true;
  countdownText.textContent = "Preparing";
  if (progressBar) {
    progressBar.style.transition = "none";
    progressBar.style.width = "0%";
  }
  activateSponsorCard(0);
}

function activateSponsorCard(activeIndex) {
  activeSponsorIndex = activeIndex;
  sponsorCards.forEach((card, index) => {
    card.classList.toggle("is-active", index === activeIndex);
    if (index === activeIndex) {
      renderSponsorMedia(card, activeSponsors[index]);
      setSponsorVolume(card, 1);
    } else {
      clearSponsorMedia(card);
    }
  });

  const sponsor = activeSponsors[activeIndex];
  if (sponsor?._id) {
    postTracking("impression", sponsor._id);
  }
}

function hydrateSponsorCards(sponsors = []) {
  activeSponsors = sponsors;
  sponsorCards.forEach((card, index) => {
    const sponsor = sponsors[index];
    const label = card.querySelector("span");
    const title = card.querySelector("h3");
    const body = card.querySelector("p");

    if (label) label.textContent = sponsor?.clientName || `Sponsored Message ${index + 1}`;
    if (title) title.textContent = sponsor?.title || `Sponsor Placement ${index + 1}`;
    if (body) body.textContent = sponsor?.body || "Add this placement from the admin dashboard.";
    clearSponsorMedia(card);

    if (sponsor?.videoUrl && sponsor.mediaType === "image") {
      card.style.backgroundImage = `linear-gradient(135deg, rgba(15, 23, 42, 0.38), rgba(15, 23, 42, 0.74)), url("${sponsor.videoUrl}")`;
      card.style.backgroundSize = "cover";
      card.style.backgroundPosition = "center";
    } else {
      card.style.backgroundImage = "";
    }
  });
}

function lockTheater(ad) {
  const duration = 60;
  const sponsors = ad?.sponsors || [];

  overlay.classList.add("is-active");
  overlay.setAttribute("aria-hidden", "false");
  adClientName.textContent = "We are processing your payroll";
  countdownText.textContent = `${duration}s`;
  if (progressBar) {
    progressBar.style.transition = "none";
    progressBar.style.width = "0%";
  }
  impressionTracked = false;
  completionTracked = false;
  setEndingFade(false);
  hydrateSponsorCards(sponsors);
  activateSponsorCard(0);
  window.clearTimeout(sponsorTimer);
  sponsorTimer = window.setTimeout(() => {
    const currentCard = sponsorCards[activeSponsorIndex];
    if (currentCard) {
      currentCard.classList.add("is-transitioning-out");
      setSponsorVolume(currentCard, 0.25);
    }
    showAdTransition("Second sponsor message");
    window.setTimeout(() => {
      if (currentCard) currentCard.classList.remove("is-transitioning-out");
      activateSponsorCard(1);
    }, 800);
  }, 29200);

  if (progressBar) {
    window.requestAnimationFrame(() => {
      progressBar.style.transition = `width ${duration}s linear`;
      progressBar.style.width = "100%";
    });
  }

  fallbackAd.hidden = false;
  adVideo.hidden = true;

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const remaining = Math.max(0, duration - elapsed);
      countdownText.textContent = `${remaining}s`;
      const activeCard = sponsorCards[activeSponsorIndex];

      if (remaining <= 5 && activeCard) {
        setEndingFade(true);
        setSponsorVolume(activeCard, remaining / 5);
      }

      if (remaining === 0) {
        window.clearInterval(timer);
        window.clearTimeout(sponsorTimer);
        setEndingFade(false);

        if (!completionTracked) {
          completionTracked = true;
          sponsors.forEach((sponsor) => postTracking("complete", sponsor?._id));
        }

        resolve();
      }
    }, 250);
  });
}

function hideTheater() {
  window.clearTimeout(sponsorTimer);
  setEndingFade(false);
  sponsorCards.forEach((card) => clearSponsorMedia(card));
  adVideo.pause();
  adVideo.removeAttribute("src");
  adVideo.load();
  overlay.classList.remove("is-active");
  overlay.setAttribute("aria-hidden", "true");
}

async function loadResults(page = 1) {
  const limit = Number(pageSize.value);
  const response = await fetch(`/payroll/results/${currentPayrollId}?page=${page}&limit=${limit}`);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Could not load payroll results.");
  }

  currentPage = payload.page;
  currentTotalPages = payload.totalPages;
  if (resultsCompany) {
    resultsCompany.textContent = payload.companyName;
  }
  pageStatus.textContent = `Page ${payload.page} of ${payload.totalPages}`;
  prevPage.disabled = payload.page <= 1;
  prevPage.hidden = payload.page <= 1;
  nextPage.disabled = payload.page >= payload.totalPages;
  nextPage.hidden = payload.page >= payload.totalPages;
  resultsBody.innerHTML = payload.rows.map((row) => {
    const buttonText = row.downloaded ? "Downloaded" : "Download Payslip (.DOCX)";
    const disabled = row.downloaded ? "disabled" : "";

    return `
      <tr>
        <td>${row.index + 1}</td>
        <td>${row.employeeName}</td>
        <td>${row.nrcNumber}</td>
        <td>${money(row.netSalary)}</td>
        <td><button class="payslip-button" type="button" data-index="${row.index}" data-name="${encodeURIComponent(row.employeeName)}" data-period="${encodeURIComponent(row.payrollPeriod || "Current Period")}" ${disabled}>${buttonText}</button></td>
      </tr>
    `;
  }).join("");
}

async function downloadPayslip(button) {
  const index = button.dataset.index;
  button.textContent = "Preparing...";
  button.disabled = true;

  try {
    const response = await fetch(`/payroll/payslip/${currentPayrollId}/${index}`);

    if (!response.ok) {
      const payload = await response.json();
      throw new Error(payload.error || "Payslip generation failed.");
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = decodeURIComponent(button.dataset.name).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
    const safePeriod = decodeURIComponent(button.dataset.period).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");

    link.href = url;
    link.download = `${safeName}-${safePeriod}-Payslip.docx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    button.textContent = "Downloaded";
    Swal.fire({ icon: "success", title: "Payslip downloaded", timer: 1400, showConfirmButton: false });
  } catch (error) {
    button.textContent = "Download Payslip (.DOCX)";
    button.disabled = false;
    Swal.fire({ icon: "error", title: "Download failed", text: error.message });
  }
}

async function processFile(file) {
  const formData = new FormData();
  formData.append("payrollFile", file);
  formData.append("paymentMethod", paymentMethod?.value || "Bank Transfer");
  showProcessingShell();

  const adPromise = fetch("/api/ads/next").then((response) => response.json());
  const payrollPromise = fetch("/payroll/process", { method: "POST", body: formData }).then(async (response) => {
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Payroll processing failed.");
    return payload;
  });

  const adResponse = await adPromise;
  const lockPromise = lockTheater(adResponse);
  const payrollResponse = await payrollPromise;

  await lockPromise;
  hideTheater();

  Swal.fire({
    icon: "success",
    title: "Payroll workspace ready",
    text: "Opening the dedicated results page now.",
    confirmButtonColor: "#10b981",
    timer: 1600,
    showConfirmButton: false
  });

  window.setTimeout(() => {
    window.location.href = payrollResponse.resultsUrl || `/payroll/workspace/${payrollResponse.payrollId}`;
  }, 900);
}

if (fileInput) {
  fileInput.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    if (resultsWorkspace) resultsWorkspace.hidden = true;

    try {
      await processFile(file);
    } catch (error) {
      hideTheater();
      Swal.fire({ icon: "error", title: "Processing stopped", text: error.message, confirmButtonColor: "#0f766e" });
    } finally {
      fileInput.value = "";
    }
  });
}

if (paymentMethod) {
  updateTemplateDownloadLink();
  paymentMethod.addEventListener("change", updateTemplateDownloadLink);
}

if (resultsBody) {
  resultsBody.addEventListener("click", (event) => {
    const button = event.target.closest(".payslip-button");
    if (button) downloadPayslip(button);
  });
}

if (pageSize) {
  pageSize.addEventListener("change", () => loadResults(1));
  prevPage.addEventListener("click", () => loadResults(Math.max(1, currentPage - 1)));
  nextPage.addEventListener("click", () => loadResults(Math.min(currentTotalPages, currentPage + 1)));

  if (currentPayrollId) {
    loadResults(1).catch((error) => {
      Swal.fire({ icon: "error", title: "Results unavailable", text: error.message });
    });
  }
}

document.querySelectorAll("[data-ad-id]").forEach((slot) => {
  if (slot.dataset.adId) {
    postTracking("impression", slot.dataset.adId);
  }
});

document.querySelectorAll("[data-ad-click]").forEach((link) => {
  link.addEventListener("click", () => {
    postTracking("click", link.dataset.adClick);
  });
});

window.setInterval(() => {
  fetch("/api/session/heartbeat", { method: "POST" }).catch(() => {});
}, 10000);
