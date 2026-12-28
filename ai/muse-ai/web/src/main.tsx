import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { CartPage, Home, OrderPage, ProductPage, Seller } from "./pages";
import { Footer, Header } from "./ui";
import "./style.css";

function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onHash = () => setHash(location.hash);
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  const [, page = "", id = ""] = hash.split("/");
  const name = page === "" ? "home" : page;
  return (
    <>
      <Header page={name} />
      {page === "p" ? <ProductPage id={id} /> : page === "cart" ? <CartPage /> : page === "order" ? <OrderPage id={id} /> : page === "seller" ? <Seller /> : <Home />}
      <Footer />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
