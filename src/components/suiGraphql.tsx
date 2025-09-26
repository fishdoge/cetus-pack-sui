import { useState, useEffect } from 'react';
import { ArrowRight, Coins, FuelIcon as Gas , Package, Minus, Plus } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getFullnodeUrl, SuiClient } from '@mysten/sui/client';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction } from '@mysten/sui/transactions';
import { Button } from "@/components/ui/button"

// Define the GraphQL client URL
const GRAPHQL_URL = 'https://sui-testnet.mystenlabs.com/graphql';

// Function to perform a GraphQL query via a direct fetch call
const fetchGraphQL = async (query: string, variables: any = {}) => {
  try {
    const response = await fetch(GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables,
      }),
    });


    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return await response.json();
  } catch (err) {
    console.error('Failed to fetch GraphQL data:', err);
    throw err;
  }
};

const COIN_IDNTIFIER_TOLAL_BALANCE_QUERY = `
  query getCoinsWithPagination($owner: SuiAddress!, $type: String = "0x2::sui::SUI") {
    address(address: $owner) {
      address
      balance(type: $type) {
        totalBalance
      }
    }
  }
`;

const COIN_IDENTIFIER_WITH_CURSOR_QUERY = `
  query getCoinsWithPagination($owner: SuiAddress!, $first: Int, $cursor: String, $type: String = "0x2::sui::SUI") {
    address(address: $owner) {
      address
      coins(first: $first, after: $cursor, type: $type) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          coinBalance
          address
        }
      }
    }
  }
`;

const LIST_PACKAGE_CONTENTS_QUERY = `
	query listPackageContents(
		$packageId: SuiAddress!
		$modulesLimit: Int
		$functionsLimit: Int
		$showModules: Boolean = true
		$showFunctions: Boolean = true
		$showParameters: Boolean = true
	) {
		object(address: $packageId) {
			asMovePackage {
				...PackageDetails
			}
		}
	}

	fragment PackageDetails on MovePackage {
		modules(first: $modulesLimit) @include(if: $showModules) {
			nodes {
				name
				...ModuleDetails
			}
		}
	}

	fragment ModuleDetails on MoveModule {
		functions(first: $functionsLimit) @include(if: $showFunctions) {
			nodes {
				name
				...FunctionDetails
			}
		}
	}

	fragment FunctionDetails on MoveFunction {
		parameters @include(if: $showParameters) {
			signature
		}
	}
`;

// Main React component
export default function SuiComponent() {
  const [packageContents, setPackageContents] = useState(null); // 新增的狀態
  const [gasPrice, setGasPrice] = useState<string | null>(null);
  const [totalBalance, setTotalBalance] = useState<string | null>(null);
  const [coins, setCoins] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setError] = useState<string | null>(null);
  const [showModules, setShowModules] = useState(true);
  const [showFunctions, setShowFunctions] = useState(true);
  const [showParameters, setShowParameters] = useState(true);
  const [expandedModules, setExpandedModules] = useState({});
  const [expandedFunctions, setExpandedFunctions] = useState({});
  const [isEverythingExpanded, setIsEverythingExpanded] = useState(true);

  // Function to get gas price
  const getChainIdentifier = async () => {
    const query = `
      query {
        epoch {
          referenceGasPrice
        }
      }
    `;
    const result = await fetchGraphQL(query);
    const referenceGasPrice = result.data?.epoch?.referenceGasPrice;
    return referenceGasPrice ? referenceGasPrice.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') : 'N/A';
  };

  // Function to get total balance
  const getCoinIdentifier3 = async () => {

    const variables = {
      owner: "0x25e6a21d3c032479b67448c44f817217791da22d12f4539264df2c884ac4301e",
      type: "0x0588cff9a50e0eaf4cd50d337c1a36570bc1517793fd3303e1513e8ad4d2aa96::usdt::USDT",
    }
    const result = await fetchGraphQL(COIN_IDNTIFIER_TOLAL_BALANCE_QUERY, variables);
    const totalBalance = result.data?.address?.balance?.totalBalance;
    return totalBalance ? totalBalance.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') : 'N/A';
  };

  // Function to get all coins with pagination and a delay to avoid 429 errors.
  const getCoinIdentifier2 = async () => {
    let allCoins: any[] = [];
    let hasNextPage = true;
    let cursor: string | null = null;
    const RETRY_DELAY_MS = 500; // Delay in milliseconds between requests

    while (hasNextPage) {
      try {
        const variables = {
          owner: "0x25e6a21d3c032479b67448c44f817217791da22d12f4539264df2c884ac4301e",
          type: "0x0588cff9a50e0eaf4cd50d337c1a36570bc1517793fd3303e1513e8ad4d2aa96::usdt::USDT",
          first: 50,
          cursor: cursor,
        }
        const result = await fetchGraphQL(COIN_IDENTIFIER_WITH_CURSOR_QUERY, variables);

        // Add a small delay to prevent hitting the rate limit
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));

        if (result.data?.address?.coins?.nodes) {
          allCoins = allCoins.concat(
            result.data.address.coins.nodes
              .filter((node: any) => node.coinBalance && parseInt(node.coinBalance) > 1)
              .map((node: any) => ({
                coinBalance: node.coinBalance ?? "",
                address: node.address ?? "",
              }))
          );
        }

        hasNextPage = result.data?.address?.coins?.pageInfo?.hasNextPage || false;
        cursor = result.data?.address?.coins?.pageInfo?.endCursor?.toString() || null;
      } catch (err) {
        console.error('Failed to fetch paginated coins:', err);
        setError('Failed to fetch coin data due to a network error.');
        break; // Exit the loop on error
      }
    }

    // Process all data at once after the loop
    return allCoins
      .sort((a, b) => parseInt(b.coinBalance.replace(/,/g, '')) - parseInt(a.coinBalance.replace(/,/g, '')))
      .map(coin => ({
        ...coin,
        coinBalance: coin.coinBalance.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','),
      }));
  };

  const getPackageContents = async () => {
    const variables = {
      packageId: "0x41bc13fc04b2d1bac01bc90e919df619eb24cfde379762613d0387c1b128b1cc",
      showModules: showModules,
      showFunctions: showFunctions,
      showParameters: showParameters,
    };
    const result = await fetchGraphQL(LIST_PACKAGE_CONTENTS_QUERY, variables);
    return result.data?.object?.asMovePackage?.modules?.nodes || null;
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [gas, balance, fetchedCoins, contents] = await Promise.all([
          getChainIdentifier(),
          getCoinIdentifier3(),
          getCoinIdentifier2(),
          getPackageContents()
        ]);
        setGasPrice(gas);
        setTotalBalance(balance);
        setCoins(fetchedCoins);
        setPackageContents(contents);

        // 新增的邏輯：在獲取新資料後，檢查是否需要展開所有項目
        if (isEverythingExpanded && contents) {
          const newExpandedModules = {};
          const newExpandedFunctions = {};
          contents.forEach(mod => {
            newExpandedModules[mod.name] = true;
            if (mod.functions && mod.functions.nodes) {
              mod.functions.nodes.forEach(func => {
                newExpandedFunctions[func.name] = true;
              });
            }
          });
          setExpandedModules(newExpandedModules);
          setExpandedFunctions(newExpandedFunctions);
        }
      } catch (err) {
        setError('Failed to fetch data.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [showModules, showFunctions, showParameters, isEverythingExpanded]);

  const toggleModule = (moduleName) => {
    setExpandedModules(prev => ({
      ...prev,
      [moduleName]: !prev[moduleName]
    }));
  };

  const toggleFunction = (functionName) => {
    setExpandedFunctions(prev => ({
      ...prev,
      [functionName]: !prev[functionName]
    }));
  };
  
  const handleToggleAll = () => {
    const newState = !isEverythingExpanded;
    setIsEverythingExpanded(newState);
    setShowModules(newState);
    setShowFunctions(newState);
    setShowParameters(newState);
    if (!newState) {
      setExpandedModules({});
      setExpandedFunctions({});
    }
  };

  // Helper function to format the parameter signature
  const formatSignature = (signature) => {
    const { ref, body } = signature;
    let typeString = '';

    if (typeof body === 'string') {
      typeString = body;
    } else if (body && body.datatype) {
      const { package: pkg, module, type, typeParameters } = body.datatype;
      typeString = `${pkg}::${module}::${type}`;
      if (typeParameters && typeParameters.length > 0) {
        const params = typeParameters.map(p => {
          if (p.datatype) {
            return formatSignature({ ref: null, body: p });
          } else {
            return `T${p.typeParameter}`;
          }
        }).join(', ');
        typeString += `<${params}>`;
      }
    }
    
    if (ref) {
      return `${ref} ${typeString}`;
    }
    return typeString;
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full p-4">
        <p className="text-gray-500">Loading data...</p>
      </div>
    );
  }

  if (err) {
    return (
      <div className="flex justify-center items-center h-full p-4">
        <p className="text-red-500">Error: {err}</p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-6">
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* 新增的程式碼包內容卡片 */}
        <Card className="col-span-1 md:col-span-2 lg:col-span-3">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                Package Contents
              </CardTitle>
              <Button onClick={handleToggleAll} variant="outline" size="sm">
                {isEverythingExpanded ? <Minus className="h-4 w-4 mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
                {isEverythingExpanded ? '全部收合' : '全部展開'}
              </Button>
            </div>
            <CardDescription>根據按鈕開關顯示模組、函式及參數</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="bg-muted p-4 rounded-md text-sm max-h-96 overflow-y-auto space-y-4">
              {packageContents && packageContents.length > 0 ? (
                packageContents.map((moduleNode, moduleIndex) => (
                  <div key={moduleIndex} className="space-y-2">
                    {showModules && (
                      <div className="flex items-center justify-between p-2 rounded-md bg-secondary cursor-pointer" onClick={() => toggleModule(moduleNode.name)}>
                        <h3 className="font-bold text-sm">Module: {moduleNode.name}</h3>
                        {expandedModules[moduleNode.name] ? <Minus className="h-4 w-4 text-muted-foreground" /> : <Plus className="h-4 w-4 text-muted-foreground" />}
                      </div>
                    )}
                    {expandedModules[moduleNode.name] && moduleNode.functions && moduleNode.functions.nodes.length > 0 ? (
                      <ul className="list-none space-y-2 ml-4">
                        {moduleNode.functions.nodes.map((functionNode, functionIndex) => (
                          <li key={functionIndex} className="space-y-1">
                            {showFunctions && (
                              <div className="flex items-center justify-between p-2 rounded-md bg-background cursor-pointer" onClick={() => toggleFunction(functionNode.name)}>
                                <p className="font-medium text-xs">Function: {functionNode.name}</p>
                                {expandedFunctions[functionNode.name] ? <Minus className="h-4 w-4 text-muted-foreground" /> : <Plus className="h-4 w-4 text-muted-foreground" />}
                              </div>
                            )}
                            {expandedFunctions[functionNode.name] && functionNode.parameters && functionNode.parameters.length > 0 && showParameters ? (
                              <div className="bg-background p-2 rounded-md mt-1 ml-4 space-y-1">
                                <p className="font-medium text-xs">Parameters:</p>
                                <ul className="list-disc list-inside space-y-1">
                                  {functionNode.parameters.map((param, paramIndex) => (
                                    <li key={paramIndex} className="font-mono text-xs text-muted-foreground break-all">
                                      {formatSignature(param.signature)}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      showModules && <p className="text-gray-500 ml-4">More detail.</p>
                    )}
                  </div>
                ))
              ) : (
                <p>No package contents found.</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Gas Price Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gas className="h-5 w-5" />
              Reference Gas Price
            </CardTitle>
            <CardDescription>Current network gas price</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2">
              <div className="text-sm font-medium">Price:</div>
              <code className="bg-muted p-2 rounded-md text-sm">{gasPrice}</code>
            </div>
          </CardContent>
        </Card>

        {/* Total Balance Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowRight className="h-5 w-5" />
              Total USDT Balance
            </CardTitle>
            <CardDescription>Aggregate balance of USDT coins</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2">
              <div className="text-sm font-medium">Balance:</div>
              <code className="bg-muted p-2 rounded-md text-sm">{totalBalance}</code>
            </div>
          </CardContent>
        </Card>

        {/* Individual Coin Balances */}
        <Card className="col-span-1 md:col-span-2 lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Coins className="h-5 w-5" />
              Individual USDT Coins (Balance &gt; 1)
            </CardTitle>
            <CardDescription>List of individual coin objects</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <div className="text-sm font-medium">Coin Objects:</div>
              <div className="bg-muted p-4 rounded-md text-sm max-h-96 overflow-y-auto">
                {coins.length > 0 ? (
                  <ul className="list-disc list-inside space-y-2">
                    {coins.map((coin, index) => (
                      <li key={index} className="break-all">
                        <strong>Balance:</strong> {coin.coinBalance} &bull; <strong>Address:</strong> {coin.address}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No coins found with a balance greater than 1.</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
