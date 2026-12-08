document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);

  if (params.get("login") === "1") {
    document.getElementById("loginOpen")?.click();
  }
});
