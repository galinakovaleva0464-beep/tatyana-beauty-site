// Галерея оригинальных сертификатов: документы отображаются без изменений.
(function () {
  var dialog = document.getElementById('certificate-dialog');
  var enlarged = document.getElementById('certificate-dialog-img');
  var heading = document.getElementById('certificate-dialog-title');
  if (!dialog || !enlarged || !heading) return;
  var cards = document.querySelectorAll('.cert-card');
  cards.forEach(function (card) {
    card.addEventListener('click', function () {
      var original = card.querySelector('img');
      var caption = card.querySelector('.cert-card__name').textContent;
      enlarged.src = original.src;
      enlarged.alt = original.alt;
      heading.textContent = caption;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });
  });
  function closeDialog() {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    enlarged.removeAttribute('src');
  }
  document.getElementById('certificate-dialog-close').addEventListener('click', closeDialog);
  dialog.addEventListener('click', function(event) {
    if (event.target === dialog) closeDialog();
  });
  dialog.addEventListener('close', function() { enlarged.removeAttribute('src'); });
})();
