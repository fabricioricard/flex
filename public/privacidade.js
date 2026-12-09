/* Idioma da política: segue o idioma do app (flexLang) e permite trocar aqui. */
(function () {
  var KEY = 'flexLang', root = document.documentElement;
  function get() { try { var s = localStorage.getItem(KEY); if (s === 'en' || s === 'pt') return s; } catch (e) {} return /^en/i.test(navigator.language || '') ? 'en' : 'pt'; }
  function set(l, save) {
    root.setAttribute('data-lang', l);
    root.lang = l === 'en' ? 'en' : 'pt-BR';
    document.title = l === 'en' ? 'Flex · Privacy policy' : 'Flex · Política de privacidade';
    document.querySelectorAll('#langbar button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-set') === l); });
    document.querySelector('.back').textContent = l === 'en' ? '← Back to Flex' : '← Voltar ao Flex';
    if (save) { try { localStorage.setItem(KEY, l); } catch (e) {} }
  }
  document.querySelectorAll('#langbar button').forEach(function (b) { b.addEventListener('click', function () { set(b.getAttribute('data-set'), true); }); });
  set(get(), false);
})();
