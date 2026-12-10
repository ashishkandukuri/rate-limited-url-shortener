const endpoint = 'http://localhost:3000/api/urls';

const totalRequests = 10;

const body = {
  url: 'https://www.example.com',
};

async function sendRequest(index) {
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    return {
      request: index,
      status: response.status,
    };
  } catch (error) {
    return {
      request: index,
      error: String(error),
    };
  }
}

async function main() {
  console.log(`Sending ${totalRequests} concurrent requests...`);

  const results = await Promise.all(
    Array.from({ length: totalRequests }, (_, index) => sendRequest(index + 1))
  );

  console.table(results);

  const allowed = results.filter((result) => result.status === 201).length;

  const rejected = results.filter((result) => result.status === 429).length;

  console.log('Total:', totalRequests);
  console.log('Allowed:', allowed);
  console.log('Rejected:', rejected);
}

main();
