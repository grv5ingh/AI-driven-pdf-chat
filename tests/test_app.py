"""No API key, Docker or real AWS account is needed to run these checks."""
import os
import unittest
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient
from botocore.exceptions import EndpointConnectionError
from openai import APIConnectionError
import httpx
from moto import mock_aws
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

import app


def make_pdf(texts):
    """Build small real PDF pages so tests exercise actual PDF extraction."""
    writer = PdfWriter()
    for text in texts:
        page = writer.add_blank_page(width=400, height=400)
        font = DictionaryObject({
            NameObject('/Type'): NameObject('/Font'),
            NameObject('/Subtype'): NameObject('/Type1'),
            NameObject('/BaseFont'): NameObject('/Helvetica'),
        })
        page[NameObject('/Resources')] = DictionaryObject({
            NameObject('/Font'): DictionaryObject({NameObject('/F1'): writer._add_object(font)})
        })
        stream = DecodedStreamObject()
        stream.set_data(f'BT /F1 12 Tf 30 350 Td ({text}) Tj ET'.encode('ascii'))
        page[NameObject('/Contents')] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


class PdfChatTests(unittest.TestCase):
    def setUp(self):
        environment = patch.dict(os.environ, {
            'DYNAMODB_ENDPOINT_URL': '', 'AWS_ACCESS_KEY_ID': 'testing',
            'AWS_SECRET_ACCESS_KEY': 'testing', 'AWS_REGION': 'us-east-1',
            'DYNAMODB_TABLE': 'pdf-chat-test',
        })
        environment.start()
        self.addCleanup(environment.stop)
        aws = mock_aws()
        aws.start()
        self.addCleanup(aws.stop)
        app.get_table.cache_clear()
        self.addCleanup(app.get_table.cache_clear)
        self.ai = Mock()
        # Deterministic vectors let us test retrieval without calling OpenAI.
        self.ai.embeddings.create.side_effect = lambda **kwargs: SimpleNamespace(data=[
            SimpleNamespace(index=i, embedding=[1.0, 0.0] if 'blue' in text.lower() else [0.0, 1.0])
            for i, text in enumerate(kwargs['input'])
        ])
        self.ai.responses.create.return_value = SimpleNamespace(output_text='The project color is blue. [Page 2]')
        ai_patch = patch.object(app, 'get_ai', return_value=self.ai)
        ai_patch.start()
        self.addCleanup(ai_patch.stop)
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def upload(self, texts):
        response = self.client.post('/upload', files={'file': ('notes.pdf', make_pdf(texts), 'application/pdf')})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()['document_id']

    def test_upload_retrieve_and_cite_only_selected_document(self):
        document_id = self.upload(['The deadline is Friday.', 'The project color is blue.'])
        self.upload(['A private unrelated document.'])
        response = self.client.post('/chat', json={'document_id': document_id, 'question': 'Is the color blue?'})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['sources'][0]['page'], 2)
        self.assertIn('[Page 2]', response.json()['answer'])
        prompt = self.ai.responses.create.call_args.kwargs['input']
        self.assertIn('The project color is blue.', prompt)
        self.assertNotIn('private unrelated', prompt)

    def test_invalid_and_blank_pdfs(self):
        for filename, content in [('notes.txt', b'hello'), ('notes.pdf', b'not PDF'), ('bad.pdf', b'%PDF-broken'), ('blank.pdf', make_pdf(['']))]:
            response = self.client.post('/upload', files={'file': (filename, content, 'application/pdf')})
            self.assertEqual(response.status_code, 400, response.text)
        self.ai.embeddings.create.assert_not_called()

    def test_size_limit_before_embedding(self):
        with patch.object(app, 'MAX_BYTES', 10):
            response = self.client.post('/upload', files={'file': ('notes.pdf', make_pdf(['Hello']), 'application/pdf')})
        self.assertEqual(response.status_code, 413)
        self.ai.embeddings.create.assert_not_called()

    def test_missing_document_and_invalid_questions(self):
        response = self.client.post('/chat', json={'document_id': 'missing', 'question': 'What color?'})
        self.assertEqual(response.status_code, 404)
        response = self.client.post('/chat', json={'document_id': 'missing', 'question': '   '})
        self.assertEqual(response.status_code, 400)
        response = self.client.post('/chat', json={'document_id': 'missing', 'question': 'x' * 2001})
        self.assertEqual(response.status_code, 422)

    def test_changed_embedding_model_requires_new_upload(self):
        document_id = self.upload(['The color is blue.'])
        with patch.object(app, 'EMBEDDING_MODEL', 'different-model'):
            response = self.client.post('/chat', json={'document_id': document_id, 'question': 'What color?'})
        self.assertEqual(response.status_code, 409)

    def test_chunk_overlap_and_page_numbers(self):
        chunks, count = app.read_chunks(make_pdf(['a' * 1500, 'blue']))
        self.assertEqual(count, 2)
        self.assertEqual(len(chunks), 3)
        self.assertEqual(chunks[0]['text'][-200:], chunks[1]['text'][:200])
        self.assertEqual(chunks[2]['page'], 2)

    def test_query_pagination(self):
        table = Mock()
        marker = {'document_id': 'demo', 'chunk_id': 0}
        table.query.side_effect = [
            {'Items': [{'chunk_id': -1}, {'chunk_id': 0}], 'LastEvaluatedKey': marker},
            {'Items': [{'chunk_id': 1}]},
        ]
        self.assertEqual(len(app.load_chunks(table, 'demo')), 2)
        self.assertEqual(table.query.call_args.kwargs['ExclusiveStartKey'], marker)

    def test_empty_model_response_is_retryable(self):
        document_id = self.upload(['The color is blue.'])
        self.ai.responses.create.return_value = SimpleNamespace(output_text='')
        response = self.client.post('/chat', json={'document_id': document_id, 'question': 'What color?'})
        self.assertEqual(response.status_code, 502)

    def test_dependency_failures_return_readable_errors(self):
        document_id = self.upload(['The color is blue.'])
        self.ai.embeddings.create.side_effect = APIConnectionError(request=httpx.Request('POST', 'https://api.openai.com'))
        response = self.client.post('/chat', json={'document_id': document_id, 'question': 'What color?'})
        self.assertEqual(response.status_code, 502)
        self.assertIn('OpenAI', response.json()['detail'])
        with patch.object(app, 'get_table', side_effect=EndpointConnectionError(endpoint_url='http://127.0.0.1:8000')):
            response = self.client.post('/chat', json={'document_id': document_id, 'question': 'What color?'})
        self.assertEqual(response.status_code, 503)
        self.assertIn('DynamoDB', response.json()['detail'])

    def test_model_can_abstain(self):
        document_id = self.upload(['The color is blue.'])
        self.ai.responses.create.return_value = SimpleNamespace(output_text='I could not find that in the PDF.')
        response = self.client.post('/chat', json={'document_id': document_id, 'question': 'What is the price?'})
        self.assertEqual(response.json()['answer'], 'I could not find that in the PDF.')
        self.assertIn('only the supplied PDF', self.ai.responses.create.call_args.kwargs['instructions'])


if __name__ == '__main__':
    unittest.main()
