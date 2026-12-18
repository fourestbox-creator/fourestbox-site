/*
 * Hosts Hairline figures on journal pages: the bench's job, without the bench.
 * Each figure file ends with hairline({ name, means, range, mount }); every
 * element with data-fig="<name>" gets one, at the middle of its range.
 * The figures loop on their own and the pointer takes over; the read-out
 * shows what is under the pointer and hides itself at rest.
 */
(() => {
  window.hairline = (fig) => {
    HL.inject(document);
    document.querySelectorAll('[data-fig="' + fig.name + '"]').forEach((host) => {
      const stage = host.querySelector(".hl-stage"), out = host.querySelector(".hl-read");
      stage.setAttribute("data-hairline", fig.name);
      stage.setAttribute("role", "img");
      stage.setAttribute("aria-label", fig.means);
      const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, stage);
      let text = null;
      const read = {
        get textContent() { return text; },
        set textContent(v) {
          text = v == null ? "" : String(v);
          if (out) out.textContent = text === "rest" ? "" : text;
        },
      };
      fig.mount({ stage, svg, read }, fig.range[1]);
      if (text === null) read.textContent = "rest";
    });
  };
})();
