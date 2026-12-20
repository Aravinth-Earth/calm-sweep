/**
 * Shared frame: the ink/paper switch in the tool bar.
 *
 * The pre-paint snippet in each page's <head> has already applied the saved
 * palette. This file only handles the button: flip the attribute, store the
 * choice under the same "site-theme" key the rest of the site uses, and keep
 * the accessible label in sync.
 */
(function () {
    'use strict';

    var root = document.documentElement;
    var btns = Array.prototype.slice.call(
        document.querySelectorAll('[data-site-theme]'),
    );
    if (!btns.length) return;

    function label() {
        var light = root.getAttribute('data-theme') === 'light';
        btns.forEach(function (btn) {
            btn.setAttribute(
                'aria-label',
                light
                    ? 'Switch to the ink palette'
                    : 'Switch to the paper palette',
            );
        });
    }

    label();

    btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
            var next =
                root.getAttribute('data-theme') === 'light'
                    ? 'current'
                    : 'light';
            root.setAttribute('data-theme', next);
            try {
                localStorage.setItem('site-theme', next);
            } catch (e) {
                /* storage unavailable -- the choice lasts this page */
            }
            label();
            document.dispatchEvent(
                new CustomEvent('site-theme-change', { detail: next }),
            );
        });
    });
})();
