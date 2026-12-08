(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG || {};
  const $ = id => document.getElementById(id);

  let supabaseClient = null;
  let currentUser = null;

  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function showStatus(message) {
    const status = $("libraryStatus");
    if (status) status.textContent = message;
  }

  function showLoginNotice() {
    $("libraryGrid")?.classList.add("hidden");
    $("loginNotice")?.classList.remove("hidden");

    if ($("userLabel")) {
      $("userLabel").textContent = "Visitante";
    }

    showStatus("Entre para acessar seus livros.");
  }

  function initializeSupabase() {
    if (
      !config.SUPABASE_URL ||
      !config.SUPABASE_ANON_KEY ||
      !window.supabase
    ) {
      showStatus("Não foi possível conectar ao sistema de contas.");
      return false;
    }

    supabaseClient = window.supabase.createClient(
      config.SUPABASE_URL,
      config.SUPABASE_ANON_KEY
    );

    return true;
  }

  function createBookCard(book) {
    const card = document.createElement("a");
    card.className = "book-card";
    card.href = `leitor.html?id=${encodeURIComponent(book.id)}`;
    card.style.textDecoration = "none";
    card.setAttribute("aria-label", `Abrir ${book.title}`);

    const cover = book.cover_url
      ? `<img src="${escapeHTML(book.cover_url)}"
          alt="Capa de ${escapeHTML(book.title)}"
          loading="lazy">`
      : `<div class="cover-placeholder">
          ${escapeHTML(book.title)}
        </div>`;

    card.innerHTML = `
      <div class="cover-wrap">${cover}</div>
      <h3>${escapeHTML(book.title)}</h3>
      <p>${escapeHTML(book.author || "Autor desconhecido")}</p>
      <p class="fine-print">Abrir livro ↗</p>
    `;

    return card;
  }

  async function loadLibrary() {
    showStatus("Carregando seus livros...");

    const grid = $("libraryGrid");
    if (!grid) return;

    try {
      const { data, error } = await supabaseClient
        .from("library_books")
        .select("*")
        .order("title", { ascending: true });

      if (error) throw error;

      grid.replaceChildren();

      if (!data || data.length === 0) {
        grid.innerHTML = `
          <p class="empty-message">
            Sua biblioteca ainda está vazia.
            Os livros autorizados aparecerão aqui.
          </p>
        `;

        showStatus("Nenhum livro disponível na sua biblioteca.");
        return;
      }

      data.forEach(book => {
        grid.appendChild(createBookCard(book));
      });

      showStatus(`${data.length} livro(s) na sua biblioteca.`);
    } catch (error) {
      console.error("Erro na biblioteca:", error);
      showStatus("Não foi possível carregar os livros.");

      grid.innerHTML = `
        <p class="empty-message">
          Ocorreu um problema ao carregar sua biblioteca.
          Tente novamente mais tarde.
        </p>
      `;
    }
  }

  async function logout() {
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      console.error(error);
      showStatus("Não foi possível sair da conta.");
      return;
    }

    window.location.href = "index.html";
  }

  async function initialize() {
    if (!initializeSupabase()) return;

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      console.error(error);
      showLoginNotice();
      return;
    }

    currentUser = data.session?.user || null;

    if (!currentUser) {
      showLoginNotice();
      return;
    }

    $("loginNotice")?.classList.add("hidden");
    $("libraryGrid")?.classList.remove("hidden");

    $("userLabel").textContent =
      currentUser.user_metadata?.display_name ||
      currentUser.email ||
      "Leitor";

    $("logoutBtn")?.classList.remove("hidden");
    $("logoutBtn")?.addEventListener("click", logout);

    await loadLibrary();

    supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        window.location.href = "index.html";
      }
    });
  }

  document.addEventListener("DOMContentLoaded", initialize);
})();
