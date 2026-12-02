import { describe, expect, it } from "vitest";
import type { ReportDocument } from "../../src/modules/reports/reports.document";
import {
  renderReportFooterTemplate,
  renderReportHtml,
} from "../../src/modules/reports/reports.html";

function makeDocument(overrides: Partial<ReportDocument> = {}): ReportDocument {
  return {
    title: "تقرير الحفظ والمراجعة",
    meta: [
      { label: "الفترة", value: "2020-11" },
      { label: "المجموعة", value: "مجموعة النور" },
    ],
    generatedAt: "2026-12-02 22:15",
    school: {
      name: "مدرسة النور لتحفيظ القرآن",
      directorName: "أ. عبد الله",
      phone: "0555 123 456",
      address: "حي النور، الجزائر",
    },
    summary: [
      { label: "عدد الطلاب", value: 24 },
      { label: "إجمالي الإيرادات", value: 150000 },
    ],
    sections: [
      {
        title: "ملخص حسب الطالب",
        columns: [
          { header: "الطالب", weight: 2 },
          { header: "الآيات", weight: 1, format: "number" },
        ],
        rows: [["محمد علي أحمد", 42]],
      },
    ],
    ...overrides,
  };
}

describe("report html renderer", () => {
  it("renders an RTL Arabic document with logical text and preserved spaces", () => {
    const html = renderReportHtml(makeDocument());

    expect(html).toContain('lang="ar" dir="rtl"');
    expect(html).toContain("تقرير الحفظ والمراجعة");
    expect(html).not.toContain("تقريرالحفظ");
    expect(html).not.toContain("والمراجعة الحفظ تقرير");
    expect(html).toContain("مدرسة النور لتحفيظ القرآن");
    expect(html).toContain("محمد علي أحمد");
  });

  it("renders summary cards, tables and formatted numbers", () => {
    const html = renderReportHtml(makeDocument());

    expect(html).toContain("عدد الطلاب");
    expect(html).toContain("150,000");
    expect(html).toContain("ملخص حسب الطالب");
    expect(html).toContain('<span class="ltr" dir="ltr">42</span>');
    expect(html).toContain('<th scope="col" class="align-center">الآيات</th>');
  });

  it("escapes dynamic text", () => {
    const html = renderReportHtml(
      makeDocument({
        title: '<script>alert("x")</script>',
        school: {
          name: "مدرسة <النور>",
          directorName: null,
          phone: null,
          address: null,
        },
      }),
    );

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("مدرسة &lt;النور&gt;");
  });

  it("renders an empty state for empty sections", () => {
    const html = renderReportHtml(
      makeDocument({
        sections: [
          {
            title: "تفاصيل الجلسات",
            columns: [{ header: "التاريخ", weight: 1, format: "ltr" }],
            rows: [],
          },
        ],
      }),
    );

    expect(html).toContain("لا توجد بيانات للفترة المحددة.");
  });

  it("builds a footer template with page numbers", () => {
    const footer = renderReportFooterTemplate(makeDocument());

    expect(footer).toContain('dir="rtl"');
    expect(footer).toContain("صفحة");
    expect(footer).toContain('class="pageNumber"');
    expect(footer).toContain('class="totalPages"');
    expect(footer).toContain("مدرسة النور لتحفيظ القرآن");
  });
});
