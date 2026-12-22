import datetime
import tempfile
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accreditations.models import ProductCertificate
from portal_access.models import BuyerPortalAccess
from products.models import Product, ProductCategory, ProductDocument
from specifications.models import CategoryAttribute, ProductAttributeValue
from supplier_offers.models import SupplierOffer
from suppliers.models import Supplier, SupplierProduct
from tenders.models import Tender, TenderRequirement


# =======================================================================
# Simplified Unified Tender Workflow Regression Tests
# =======================================================================
class SimplifiedTenderWorkflowTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(
            username="unified_tender_tester",
            password="testpassword123",
        )
        self.client = APIClient(HTTP_HOST="127.0.0.1")
        self.client.force_authenticate(user=self.user)

        self.portal = BuyerPortalAccess.objects.create(
            country="UAE",
            state="DUBAI",
            emirate="DUBAI",
            buyer_company="DEWA Unified Buyer",
            source_portal=BuyerPortalAccess.SourcePortal.SAP_ARIBA,
            buyer_email="tenders@dewa.gov.ae",
        )
        self.category = ProductCategory.objects.create(
            code="UNI_MECH",
            name="Unified Mechanical",
        )
        self.supplier = Supplier.objects.create(
            supplier_name="Gulf Flow Trading LLC",
            supplier_type=Supplier.SupplierType.DISTRIBUTOR,
            country="UAE",
        )
        self.p1 = Product.objects.create(
            category=self.category,
            name="Gate Valve DN80 PN16",
            sku="UNI-GV-01",
            unit_price=Decimal("450.00"),
            currency="USD",
            status=Product.Status.ACTIVE,
        )
        self.p2 = Product.objects.create(
            category=self.category,
            name="Gate Valve DN80 PN25",
            sku="UNI-GV-02",
            unit_price=Decimal("520.00"),
            currency="USD",
            status=Product.Status.ACTIVE,
        )
        sp1 = SupplierProduct.objects.create(
            supplier=self.supplier,
            product=self.p1,
            model_number="GF-GV-80",
        )
        self.offer1 = SupplierOffer.objects.create(
            supplier_product=sp1,
            unit_price=Decimal("1650.00"),
            currency="AED",
            unit_of_measure="Nos",
            minimum_order_quantity=1,
            delivery_days=10,
            stock_availability=SupplierOffer.StockAvailability.IN_STOCK,
            offer_status=SupplierOffer.OfferStatus.ACTIVE,
        )

    def test_rfq_and_rfp_use_same_registration_and_save_tender_type(self):
        """RFQ and RFP use identical registration payload and persist their tender_type & default draft status."""
        for ttype, num in [("RFQ", "UNI-RFQ-001"), ("RFP", "UNI-RFP-001"), ("RFI", "UNI-RFI-001")]:
            res = self.client.post(
                "/api/tenders/",
                {
                    "buyer_portal": self.portal.id,
                    "tender_number": num,
                    "tender_type": ttype,
                    "title": f"Unified {ttype} Tender",
                    "description": "Standard procurement scope",
                },
                format="json",
            )
            self.assertEqual(res.status_code, 201, res.content)
            data = res.json()
            self.assertEqual(data["tender_type"], ttype)
            self.assertEqual(data["status"], "draft")
            self.assertEqual(data["buyer_company"], "DEWA Unified Buyer")
            self.assertEqual(data["buyer_country"], "UAE")

    def test_tender_documents_upload_download_delete_and_submission_docs(self):
        """Documents (BOQ, Spec, Final Quotation, Submission Document) upload, download & delete cleanly."""
        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                t = Tender.objects.create(
                    buyer_portal=self.portal,
                    tender_number="UNI-DOC-001",
                    tender_type=Tender.TenderType.RFP,
                    title="Document Upload Test Tender",
                )
                f1 = SimpleUploadedFile("spec.pdf", b"%PDF-1.4 spec", content_type="application/pdf")
                up1 = self.client.post(
                    f"/api/tenders/{t.id}/documents/",
                    {"doc_type": "specification", "title": "Main Specification PDF", "file": f1},
                    format="multipart",
                )
                self.assertEqual(up1.status_code, 201, up1.content)
                doc_id = up1.json()[0]["id"]

                dl = self.client.get(f"/api/tenders/{t.id}/documents/{doc_id}/download/")
                self.assertEqual(dl.status_code, 200)
                dl.close()

                f2 = SimpleUploadedFile("quote.pdf", b"%PDF-1.4 quote", content_type="application/pdf")
                up2 = self.client.post(
                    f"/api/tenders/{t.id}/documents/",
                    {"doc_type": "final_quotation", "title": "Final Commercial Quote", "file": f2},
                    format="multipart",
                )
                self.assertEqual(up2.status_code, 201, up2.content)

                pkg = self.client.get(f"/api/tenders/{t.id}/response-package/").json()
                self.assertEqual(len(pkg["tender_documents"]), 2)
                self.assertEqual(len(pkg["submission_documents"]), 1)

                del_res = self.client.delete(f"/api/tenders/{t.id}/documents/{doc_id}/")
                self.assertEqual(del_res.status_code, 200)

    def test_multiple_boq_shortlist_compare_select_with_offer_and_package(self):
        """End-to-end 5-step workflow: multiple BOQ items -> shortlist -> compare -> manual select w/ offer -> package."""
        t = Tender.objects.create(
            buyer_portal=self.portal,
            tender_number="UNI-FLOW-001",
            tender_type=Tender.TenderType.RFQ,
            title="Full 5-Step Workflow Tender",
        )
        r1 = self.client.post(
            f"/api/tenders/{t.id}/requirements/",
            {
                "boq_number": "1.1",
                "required_product_name": "Gate Valve DN80",
                "category": self.category.id,
                "quantity": "10.00",
                "uom": "Nos",
            },
            format="json",
        )
        self.assertEqual(r1.status_code, 201, r1.content)
        req1_id = r1.json()["id"]

        r2 = self.client.post(
            f"/api/tenders/{t.id}/requirements/",
            {
                "boq_number": "1.2",
                "required_product_name": "Backup Gate Valve DN80",
                "category": self.category.id,
                "quantity": "5.00",
                "uom": "Nos",
            },
            format="json",
        )
        self.assertEqual(r2.status_code, 201, r2.content)
        self.assertEqual(TenderRequirement.objects.filter(tender=t).count(), 2)

        # Shortlist candidates -> status moves to 'sourcing'
        bulk = self.client.post(
            f"/api/requirements/{req1_id}/candidates/bulk/",
            {"product_ids": [self.p1.id, self.p2.id]},
            format="json",
        )
        self.assertEqual(bulk.status_code, 201, bulk.content)
        t.refresh_from_db()
        self.assertEqual(t.status, Tender.Status.SOURCING)

        # Compare candidates -> status moves to 'comparing'
        cmp_res = self.client.post(
            "/api/comparisons/compare/",
            {"requirement_id": req1_id},
            format="json",
        )
        self.assertEqual(cmp_res.status_code, 200, cmp_res.content)
        t.refresh_from_db()
        self.assertEqual(t.status, Tender.Status.COMPARING)

        # Select product with linked supplier_offer & validate quantity limit
        over_qty = self.client.post(
            f"/api/requirements/{req1_id}/selections/",
            {
                "product": self.p1.id,
                "supplier_offer": self.offer1.id,
                "selected_quantity": "15.00",
            },
            format="json",
        )
        self.assertEqual(over_qty.status_code, 400)

        sel_ok = self.client.post(
            f"/api/requirements/{req1_id}/selections/",
            {
                "product": self.p1.id,
                "supplier_offer": self.offer1.id,
                "selected_quantity": "10.00",
                "compliance_notes": "Approved Gulf Flow offer",
            },
            format="json",
        )
        self.assertEqual(sel_ok.status_code, 201, sel_ok.content)
        self.assertEqual(
            sel_ok.json()["selection"]["supplier_name"], "Gulf Flow Trading LLC"
        )

        # Response package reflects selected product & linked offer
        pkg = self.client.get(f"/api/tenders/{t.id}/response-package/").json()
        self.assertEqual(pkg["selected_product_ids"], [self.p1.id])
        self.assertEqual(
            pkg["compliance_sheet"]["items"][0]["selections"][0]["supplier_name"],
            "Gulf Flow Trading LLC",
        )
        # Tender is never auto-marked submitted
        t.refresh_from_db()
        self.assertNotEqual(t.status, Tender.Status.SUBMITTED)

    def test_existing_product_comparison_and_saved_report_continue_to_work(self):
        """Existing Product Comparison (without requirement_id) requires >=2 products and saves cleanly."""
        one_prod = self.client.post(
            "/api/comparisons/compare/",
            {"product_ids": [self.p1.id]},
            format="json",
        )
        self.assertEqual(one_prod.status_code, 400)

        two_prod = self.client.post(
            "/api/comparisons/compare/",
            {"product_ids": [self.p1.id, self.p2.id]},
            format="json",
        )
        self.assertEqual(two_prod.status_code, 200, two_prod.content)
        self.assertEqual(len(two_prod.json()["products"]), 2)
        self.assertNotIn("requirement_baseline", two_prod.json())

        saved = self.client.post(
            "/api/comparisons/save/",
            {
                "title": "Standard Gate Valve Comparison",
                "product_ids": [self.p1.id, self.p2.id],
            },
            format="json",
        )
        self.assertEqual(saved.status_code, 201, saved.content)

        saved_list = self.client.get("/api/comparisons/")
        self.assertEqual(saved_list.status_code, 200)
        self.assertTrue(
            any(c["title"] == "Standard Gate Valve Comparison" for c in saved_list.json())
        )

    def test_tender_requirement_comparison_specs_certs_and_commercial_separation(self):
        """Tender Requirement mode evaluates specs (including min thresholds), mandatory certs, and price separately."""
        attr_temp = CategoryAttribute.objects.create(
            category=self.category,
            name="Operating Temperature",
            code="TEMP",
            unit="°C",
            data_type=CategoryAttribute.DataType.TEXT,
            is_required=True,
        )
        ProductAttributeValue.objects.create(
            product=self.p1,
            attribute=attr_temp,
            value_text="250",
        )
        # p2 intentionally omits Operating Temperature (missing mandatory spec)
        ProductCertificate.objects.create(
            product=self.p1,
            certificate_name="API 6D",
        )
        # p2 intentionally omits API 6D (missing mandatory cert)

        t = Tender.objects.create(
            buyer_portal=self.portal,
            tender_number="UNI-CMP-001",
            tender_type=Tender.TenderType.RFQ,
            title="Requirement Reference Comparison Tender",
            currency="AED",
        )
        req_res = self.client.post(
            f"/api/tenders/{t.id}/requirements/",
            {
                "boq_number": "2.1",
                "required_product_name": "High Temp Gate Valve DN80",
                "category": self.category.id,
                "quantity": "20.00",
                "uom": "Nos",
                "buyer_target_price": "1000.00",
                "specifications": [
                    {
                        "attribute": attr_temp.id,
                        "value_text": "Minimum 200",
                        "is_mandatory": True,
                    }
                ],
                "certificates": [
                    {"certificate_name": "API 6D", "is_mandatory": True}
                ],
            },
            format="json",
        )
        self.assertEqual(req_res.status_code, 201, req_res.content)
        req_id = req_res.json()["id"]

        # Single product comparison works in Tender Requirement mode
        single_cmp = self.client.post(
            "/api/comparisons/compare/",
            {"requirement_id": req_id, "product_ids": [self.p1.id]},
            format="json",
        )
        self.assertEqual(single_cmp.status_code, 200, single_cmp.content)
        self.assertEqual(len(single_cmp.json()["products"]), 1)

        # Two-product comparison against requirement
        cmp_res = self.client.post(
            "/api/comparisons/compare/",
            {"requirement_id": req_id, "product_ids": [self.p1.id, self.p2.id]},
            format="json",
        )
        self.assertEqual(cmp_res.status_code, 200, cmp_res.content)
        body = cmp_res.json()
        cols = {c["product_id"]: c for c in body["products"]}
        self.assertFalse(cols[self.p1.id]["has_mandatory_mismatch"])
        self.assertEqual(cols[self.p1.id]["technical_match_percent"], 100)
        # Missing mandatory spec & cert on p2 must NOT be treated as matches
        self.assertTrue(cols[self.p2.id]["has_mandatory_mismatch"])
        self.assertEqual(cols[self.p2.id]["technical_match_percent"], 0)

        rows_by_name = {r["criterion"]: r for r in body["rows"]}
        self.assertEqual(
            rows_by_name["Operating Temperature"]["statuses"][str(self.p1.id)],
            "match",
        )
        self.assertEqual(
            rows_by_name["Operating Temperature"]["statuses"][str(self.p2.id)],
            "not_provided",
        )
        self.assertEqual(
            rows_by_name["Certificates"]["statuses"][str(self.p1.id)],
            "match",
        )
        self.assertEqual(
            rows_by_name["Certificates"]["statuses"][str(self.p2.id)],
            "not_provided",
        )

    def test_selection_validation_unrelated_or_expired_offer_partial_full_and_docs(self):
        """Reject unrelated/expired offers & invalid quantities; verify partial/full mapping & docs."""
        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                ProductDocument.objects.create(
                    product=self.p1,
                    title="Kitz DN80 Technical Datasheet",
                    document_type=ProductDocument.DocumentType.DATASHEET,
                    file=SimpleUploadedFile("kitz_ds.pdf", b"%PDF-1.4 ds"),
                )
                sp2 = SupplierProduct.objects.create(
                    supplier=self.supplier,
                    product=self.p2,
                    manufacturer="KSB",
                    model_number="KSB-80",
                )
                expired_offer = SupplierOffer.objects.create(
                    supplier_product=sp2,
                    unit_price=Decimal("700.00"),
                    currency="AED",
                    offer_status=SupplierOffer.OfferStatus.EXPIRED,
                )
                past_valid_offer = SupplierOffer.objects.create(
                    supplier_product=sp2,
                    unit_price=Decimal("710.00"),
                    currency="AED",
                    offer_status=SupplierOffer.OfferStatus.ACTIVE,
                    valid_until=datetime.date(2020, 1, 1),
                )

                t = Tender.objects.create(
                    buyer_portal=self.portal,
                    tender_number="UNI-SEL-001",
                    tender_type=Tender.TenderType.RFP,
                    title="Selection Validation Tender",
                )
                req = TenderRequirement.objects.create(
                    tender=t,
                    boq_number="3.1",
                    required_product_name="Gate Valve DN80",
                    category=self.category,
                    quantity=Decimal("20.00"),
                    uom="Nos",
                )

                # Unrelated supplier offer (offer1 belongs to p1, not p2) rejected
                bad_offer = self.client.post(
                    f"/api/requirements/{req.id}/selections/",
                    {
                        "product": self.p2.id,
                        "supplier_offer": self.offer1.id,
                        "selected_quantity": "5.00",
                    },
                    format="json",
                )
                self.assertEqual(bad_offer.status_code, 400)

                # Expired status offer rejected
                exp_res = self.client.post(
                    f"/api/requirements/{req.id}/selections/",
                    {
                        "product": self.p2.id,
                        "supplier_offer": expired_offer.id,
                        "selected_quantity": "5.00",
                    },
                    format="json",
                )
                self.assertEqual(exp_res.status_code, 400)

                # Past valid_until offer rejected
                past_res = self.client.post(
                    f"/api/requirements/{req.id}/selections/",
                    {
                        "product": self.p2.id,
                        "supplier_offer": past_valid_offer.id,
                        "selected_quantity": "5.00",
                    },
                    format="json",
                )
                self.assertEqual(past_res.status_code, 400)

                # Zero / negative quantity rejected
                zero_res = self.client.post(
                    f"/api/requirements/{req.id}/selections/",
                    {"product": self.p1.id, "selected_quantity": "0"},
                    format="json",
                )
                self.assertEqual(zero_res.status_code, 400)

                # Partial mapping (12 / 20)
                part_res = self.client.post(
                    f"/api/requirements/{req.id}/selections/",
                    {
                        "product": self.p1.id,
                        "supplier_offer": self.offer1.id,
                        "selected_quantity": "12.00",
                    },
                    format="json",
                )
                self.assertEqual(part_res.status_code, 201, part_res.content)
                self.assertTrue(part_res.json()["summary"]["is_partially_mapped"])
                self.assertFalse(part_res.json()["summary"]["is_fully_mapped"])
                self.assertEqual(
                    part_res.json()["summary"]["remaining_quantity"], "8.00"
                )

                # Over-allocation on remaining (9 > 8) rejected
                over_res = self.client.post(
                    f"/api/requirements/{req.id}/selections/",
                    {"product": self.p2.id, "selected_quantity": "9.00"},
                    format="json",
                )
                self.assertEqual(over_res.status_code, 400)

                # Complete mapping with second product (8 / 20 -> 20 / 20 Mapped)
                full_res = self.client.post(
                    f"/api/requirements/{req.id}/selections/",
                    {"product": self.p2.id, "selected_quantity": "8.00"},
                    format="json",
                )
                self.assertEqual(full_res.status_code, 201, full_res.content)
                self.assertTrue(full_res.json()["summary"]["is_fully_mapped"])
                self.assertTrue(full_res.json()["summary"]["is_split"])

                # Selected product documents appear in Document Submission package
                pkg = self.client.get(
                    f"/api/tenders/{t.id}/response-package/"
                ).json()
                self.assertTrue(
                    any(
                        d["title"] == "Kitz DN80 Technical Datasheet"
                        for d in pkg["product_documents"]
                    )
                )

    def test_unauthorized_access_is_rejected(self):
        """Unauthenticated requests to tenders, BOQs, comparisons & selections are rejected with 401."""
        anon = APIClient(HTTP_HOST="127.0.0.1")
        t = Tender.objects.create(
            buyer_portal=self.portal,
            tender_number="UNI-AUTH-001",
            tender_type=Tender.TenderType.RFQ,
            title="Auth Guard Tender",
        )
        req = TenderRequirement.objects.create(
            tender=t,
            boq_number="4.1",
            required_product_name="Valve",
            category=self.category,
            quantity=Decimal("1.00"),
            uom="Nos",
        )
        self.assertIn(anon.get("/api/tenders/").status_code, (401, 403))
        self.assertIn(anon.get(f"/api/tenders/{t.id}/").status_code, (401, 403))
        self.assertIn(
            anon.post(
                "/api/comparisons/compare/",
                {"requirement_id": req.id, "product_ids": [self.p1.id]},
                format="json",
            ).status_code,
            (401, 403),
        )
        self.assertIn(
            anon.post(
                f"/api/requirements/{req.id}/selections/",
                {"product": self.p1.id, "selected_quantity": "1.00"},
                format="json",
            ).status_code,
            (401, 403),
        )
