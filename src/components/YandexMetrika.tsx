"use client";

import { useEffect } from "react";
import Script from "next/script";

import { handleDocumentClick, YM_ID } from "@/lib/metrika";

/**
 * Счётчик Яндекс.Метрики + делегированный обработчик кликов (tg_click,
 * bot_start, cta_click). Только клиент: ни одного обращения к window на сервере.
 * Без NEXT_PUBLIC_YM_ID не рендерит ничего.
 */
export function YandexMetrika() {
  useEffect(() => {
    if (!YM_ID) return;
    // capture — чтобы цель уходила даже если обработчик кнопки остановит всплытие
    document.addEventListener("click", handleDocumentClick, true);
    return () => document.removeEventListener("click", handleDocumentClick, true);
  }, []);

  if (!YM_ID) return null;

  return (
    <>
      <Script id="yandex-metrika" strategy="afterInteractive">
        {`(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();for(var j=0;j<e.scripts.length;j++){if(e.scripts[j].src===r){return;}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,"script","https://mc.yandex.ru/metrika/tag.js","ym");ym(${YM_ID},"init",{clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:false});`}
      </Script>
      <noscript>
        <div>
          {/* noscript-пиксель Метрики: next/image здесь не нужен и не сработает */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`https://mc.yandex.ru/watch/${YM_ID}`}
            style={{ position: "absolute", left: "-9999px" }}
            alt=""
          />
        </div>
      </noscript>
    </>
  );
}
