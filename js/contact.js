// The address is only put together when someone clicks, so it never sits in the page source.
document.querySelectorAll("a.email[data-user]").forEach((link) => {
  link.addEventListener("click", (e) => {
    e.preventDefault();
    window.location.href = "mailto:" + link.dataset.user + "@" + link.dataset.domain;
  });
});
